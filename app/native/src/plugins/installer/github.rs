//! Repository coordinates, GitHub URLs and bounded HTTP downloads.

use std::future::Future;
use std::path::PathBuf;
use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;

use futures_util::StreamExt;
use reqwest::{StatusCode, Url};

use crate::plugins::view_asset_name;

use super::{PluginInstallError, PluginInstallErrorKind, PluginManager};

const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

pub(super) struct GithubUrls {
    pub(super) api: Url,
    pub(super) raw: Url,
    /// Base for release asset downloads.
    pub(super) web: Url,
}

pub(super) struct DownloadResponse {
    pub(super) status: StatusCode,
    pub(super) rate_limited: bool,
    pub(super) retry_after: Option<String>,
    pub(super) bytes: Vec<u8>,
}

pub(super) trait Downloader: Send + Sync {
    fn get(
        &self,
        url: Url,
        limit: usize,
    ) -> Pin<Box<dyn Future<Output = Result<DownloadResponse, PluginInstallError>> + Send + '_>>;
}

#[derive(Clone, Debug)]
pub(super) struct Repository {
    pub(super) owner: String,
    pub(super) name: String,
    pub(super) display: String,
}

struct ReqwestDownloader {
    client: reqwest::Client,
}

pub(super) enum MissingResponse {
    Release,
    Commit,
    PackageFile(String),
    /// A view file that is neither a release asset nor in the commit.
    ViewFile(String),
    ReleaseAsset(String),
}

impl PluginManager {
    pub(super) fn new(
        declarations_path: PathBuf,
        lock_path: PathBuf,
        packages_dir: PathBuf,
    ) -> Result<Self, PluginInstallError> {
        // reqwest intentionally leaves provider choice to the application.
        // Installing ring is idempotent; another caller may have done it.
        let _ = rustls::crypto::ring::default_provider().install_default();
        let client = reqwest::Client::builder()
            .user_agent(format!("renCal/{}", crate::APP_VERSION))
            .timeout(REQUEST_TIMEOUT)
            .build()
            .map_err(|error| {
                PluginInstallError::new(
                    PluginInstallErrorKind::Network,
                    format!("could not create GitHub client: {error}"),
                )
            })?;
        let urls = GithubUrls {
            api: Url::parse("https://api.github.com/").expect("valid GitHub API URL"),
            raw: Url::parse("https://raw.githubusercontent.com/").expect("valid GitHub raw URL"),
            web: Url::parse("https://github.com/").expect("valid GitHub URL"),
        };
        Ok(Self::with_downloader(
            declarations_path,
            lock_path,
            packages_dir,
            urls,
            super::resolve::HOST_TARGETS,
            Arc::new(ReqwestDownloader { client }),
        ))
    }

    pub(super) fn api_url(&self, repository: &Repository, suffix: &[&str]) -> Url {
        let mut url = self.inner.urls.api.clone();
        url.path_segments_mut()
            .expect("GitHub API base can be a path base")
            .extend(["repos", &repository.owner, &repository.name])
            .extend(suffix.iter().copied());
        url
    }

    pub(super) fn raw_url(&self, repository: &Repository, reference: &str, path: &str) -> Url {
        let mut url = self.inner.urls.raw.clone();
        url.path_segments_mut()
            .expect("GitHub raw base can be a path base")
            .extend([&repository.owner, &repository.name, reference])
            .extend(path.split('/'));
        url
    }

    pub(super) fn release_asset_url(&self, repository: &Repository, tag: &str, asset: &str) -> Url {
        let mut url = self.inner.urls.web.clone();
        url.path_segments_mut()
            .expect("GitHub base can be a path base")
            .extend([&repository.owner, &repository.name])
            .extend(["releases", "download", tag, asset]);
        url
    }

    pub(super) async fn fetch_optional(
        &self,
        url: Url,
        limit: usize,
    ) -> Result<Option<Vec<u8>>, PluginInstallError> {
        let response = self.inner.downloader.get(url, limit).await?;
        if response.status == StatusCode::NOT_FOUND {
            return Ok(None);
        }
        self.read_response(response, limit, MissingResponse::Release)
            .await
            .map(Some)
    }

    pub(super) async fn fetch_bounded(
        &self,
        url: Url,
        limit: usize,
        missing: MissingResponse,
    ) -> Result<Vec<u8>, PluginInstallError> {
        let response = self.inner.downloader.get(url, limit).await?;
        self.read_response(response, limit, missing).await
    }

    async fn read_response(
        &self,
        response: DownloadResponse,
        _limit: usize,
        missing: MissingResponse,
    ) -> Result<Vec<u8>, PluginInstallError> {
        let status = response.status;
        if response.rate_limited {
            let retry = response
                .retry_after
                .map(|seconds| format!("; retry after {seconds} seconds"))
                .unwrap_or_default();
            return Err(PluginInstallError::new(
                PluginInstallErrorKind::RateLimited,
                format!("GitHub rate limit exceeded{retry}"),
            ));
        }
        if status == StatusCode::NOT_FOUND {
            return Err(match missing {
                MissingResponse::Release => PluginInstallError::new(
                    PluginInstallErrorKind::MissingRelease,
                    "repository has no matching stable release",
                ),
                MissingResponse::Commit => PluginInstallError::new(
                    PluginInstallErrorKind::MissingRelease,
                    "repository reference was not found",
                ),
                MissingResponse::PackageFile(path) => PluginInstallError::invalid_package(format!(
                    "plugin reference does not contain {path:?}"
                )),
                MissingResponse::ViewFile(path) => PluginInstallError::invalid_package(format!(
                    "{path:?} is not in the repository or a release; publish a release with {:?} attached",
                    view_asset_name(&path)
                )),
                MissingResponse::ReleaseAsset(name) => PluginInstallError::new(
                    PluginInstallErrorKind::MissingRelease,
                    format!("release asset {name:?} was not found"),
                ),
            });
        }
        if !status.is_success() {
            return Err(PluginInstallError::new(
                PluginInstallErrorKind::Network,
                format!("GitHub request failed with HTTP {status}"),
            ));
        }
        Ok(response.bytes)
    }
}

impl Downloader for ReqwestDownloader {
    fn get(
        &self,
        url: Url,
        limit: usize,
    ) -> Pin<Box<dyn Future<Output = Result<DownloadResponse, PluginInstallError>> + Send + '_>>
    {
        // Allow large provider archives at least 256 KiB/s instead of the
        // client's fixed timeout.
        let timeout = REQUEST_TIMEOUT.max(Duration::from_secs((limit / (256 * 1024)) as u64));
        Box::pin(async move {
            let response = self
                .client
                .get(url)
                .timeout(timeout)
                .send()
                .await
                .map_err(|error| {
                    PluginInstallError::new(
                        PluginInstallErrorKind::Network,
                        format!("could not reach GitHub: {error}"),
                    )
                })?;
            let status = response.status();
            let rate_limited = status == StatusCode::TOO_MANY_REQUESTS
                || (status == StatusCode::FORBIDDEN
                    && response
                        .headers()
                        .get("x-ratelimit-remaining")
                        .is_some_and(|remaining| remaining == "0"));
            let retry_after = response
                .headers()
                .get("retry-after")
                .and_then(|value| value.to_str().ok())
                .map(str::to_owned);
            if !status.is_success() {
                return Ok(DownloadResponse {
                    status,
                    rate_limited,
                    retry_after,
                    bytes: Vec::new(),
                });
            }
            if response
                .content_length()
                .is_some_and(|length| length > limit as u64)
            {
                return Err(PluginInstallError::invalid_package(format!(
                    "download exceeds the {limit} byte limit"
                )));
            }

            let mut bytes = Vec::new();
            let mut stream = response.bytes_stream();
            while let Some(chunk) = stream.next().await {
                let chunk = chunk.map_err(|error| {
                    PluginInstallError::new(
                        PluginInstallErrorKind::Network,
                        format!("GitHub download failed: {error}"),
                    )
                })?;
                if bytes.len() + chunk.len() > limit {
                    return Err(PluginInstallError::invalid_package(format!(
                        "download exceeds the {limit} byte limit"
                    )));
                }
                bytes.extend_from_slice(&chunk);
            }
            Ok(DownloadResponse {
                status,
                rate_limited,
                retry_after,
                bytes,
            })
        })
    }
}

impl Repository {
    pub(super) fn parse(value: &str) -> Result<Self, PluginInstallError> {
        let coordinates = if value.contains("://") {
            let url = Url::parse(value).map_err(|_| Self::invalid(value))?;
            if url.scheme() != "https"
                || !url
                    .host_str()
                    .is_some_and(|host| host.eq_ignore_ascii_case("github.com"))
                || !url.username().is_empty()
                || url.password().is_some()
                || url.port().is_some()
                || url.query().is_some()
                || url.fragment().is_some()
            {
                return Err(Self::invalid(value));
            }
            let path = url
                .path()
                .strip_prefix('/')
                .unwrap_or_default()
                .trim_end_matches('/');
            path.strip_suffix(".git").unwrap_or(path).to_string()
        } else {
            value.to_string()
        };

        let Some((owner, name)) = coordinates.split_once('/') else {
            return Err(Self::invalid(value));
        };
        let valid_owner = valid_segment(owner, false);
        let valid_name = valid_segment(name, true) && !name.contains('/');
        if !valid_owner || !valid_name {
            return Err(Self::invalid(value));
        }
        Ok(Self {
            owner: owner.to_string(),
            name: name.to_string(),
            display: format!("{owner}/{name}"),
        })
    }

    fn invalid(value: &str) -> PluginInstallError {
        PluginInstallError::new(
            PluginInstallErrorKind::InvalidInput,
            format!(
                "repository {value:?} must be owner/repo or an HTTPS github.com repository URL"
            ),
        )
    }
}

fn valid_segment(value: &str, allow_dot: bool) -> bool {
    !value.is_empty()
        && value.bytes().all(|byte| {
            byte.is_ascii_alphanumeric()
                || byte == b'-'
                || byte == b'_'
                || (allow_dot && byte == b'.')
        })
}
