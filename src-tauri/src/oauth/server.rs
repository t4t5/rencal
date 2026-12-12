use anyhow::{Context, Result, anyhow};
use socket2::{Domain, Socket, Type};
use std::collections::HashMap;
use std::net::SocketAddr;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpListener;
use url::Url;

pub struct OAuthCallbackParams {
    pub code: String,
    pub state: String,
}

const SUCCESS_RESPONSE: &str = r#"HTTP/1.1 200 OK
Content-Type: text/html; charset=utf-8
Connection: close

<!doctype html>
<html>
<head>
    <title>Authentication Successful</title>
</head>
<body>
    <h1>Authentication Successful</h1>
    <p>You can close this window and return to renCal.</p>
</body>
</html>
"#;

const ERROR_RESPONSE: &str = r#"HTTP/1.1 200 OK
Content-Type: text/html; charset=utf-8
Connection: close

<!doctype html>
<html>
<head>
    <title>Authentication Failed</title>
</head>
<body>
    <h1>Authentication Failed</h1>
    <p>You can close this window and return to renCal.</p>
</body>
</html>
"#;

/// Creates a localhost TCP listener on the specified port with SO_REUSEADDR enabled
///
/// SO_REUSEADDR allows immediate port rebinding, which is important for OAuth flows
/// where the user might cancel and retry quickly.
pub fn create_localhost_listener(port: u16) -> Result<TcpListener> {
    let bind_addr: SocketAddr = format!("127.0.0.1:{}", port)
        .parse()
        .context("Failed to parse bind address")?;

    // Create socket with SO_REUSEADDR to allow immediate rebinding
    let socket =
        Socket::new(Domain::IPV4, Type::STREAM, None).context("Failed to create socket")?;
    socket
        .set_reuse_address(true)
        .context("Failed to set SO_REUSEADDR")?;
    socket
        .set_nonblocking(true)
        .context("Failed to set non-blocking mode")?;
    socket
        .bind(&bind_addr.into())
        .with_context(|| format!("Failed to bind to {}", bind_addr))?;
    socket.listen(1).context("Failed to listen on socket")?;

    // Convert to async listener
    let std_listener: std::net::TcpListener = socket.into();
    let listener =
        TcpListener::from_std(std_listener).context("Failed to create async listener")?;

    Ok(listener)
}

/// Waits for OAuth callback, parses authorization code from HTTP request
/// 1. Accepts a single HTTP connection
/// 2. Reads the HTTP request line (e.g., "GET /callback?code=... HTTP/1.1")
/// 3. Sends a success HTML response to the browser
/// 4. Extracts and returns the authorization code from the URL
pub async fn handle_oauth_callback(
    listener: TcpListener,
    port: u16,
) -> Result<OAuthCallbackParams> {
    // Wait for the OAuth callback
    let (mut stream, _) = listener
        .accept()
        .await
        .context("Failed to accept connection")?;

    let mut reader = BufReader::new(&mut stream);
    let mut http_request = String::new();
    reader
        .read_line(&mut http_request)
        .await
        .context("Failed to read HTTP request")?;

    let result = parse_oauth_callback_params(port, &http_request);

    // Send response to browser without reflecting untrusted query parameters
    let response = if result.is_ok() {
        SUCCESS_RESPONSE
    } else {
        ERROR_RESPONSE
    };
    stream
        .write_all(response.as_bytes())
        .await
        .context("Failed to write HTTP response")?;
    stream
        .flush()
        .await
        .context("Failed to flush HTTP response")?;

    result
}

fn parse_oauth_callback_params(port: u16, http_request: &str) -> Result<OAuthCallbackParams> {
    let path = http_request
        .split_whitespace()
        .nth(1)
        .ok_or_else(|| anyhow!("Invalid HTTP request format"))?;

    let callback_url = format!("http://localhost:{}{}", port, path);
    let url = Url::parse(&callback_url).context("Failed to parse callback URL")?;

    if let Some((_, error)) = url.query_pairs().find(|(key, _)| key == "error") {
        let description = url
            .query_pairs()
            .find(|(key, _)| key == "error_description")
            .map(|(_, value)| value.to_string())
            .filter(|value| !value.trim().is_empty());

        return match description {
            Some(desc) => Err(anyhow!("OAuth provider returned {error}: {desc}")),
            None => Err(anyhow!("OAuth provider returned {error}")),
        };
    }

    let code = url
        .query_pairs()
        .find(|(key, _)| key == "code")
        .map(|(_, value)| value.to_string())
        .ok_or_else(|| anyhow!("Authorization code not found in callback URL"))?;

    let state = url
        .query_pairs()
        .find(|(key, _)| key == "state")
        .map(|(_, value)| value.to_string())
        .ok_or_else(|| anyhow!("State not found in callback URL"))?;

    Ok(OAuthCallbackParams { code, state })
}

/// Waits for a callback and returns all query parameters as a HashMap.
/// Used for HostedOAuth which returns access_token, refresh_token, etc.
pub async fn handle_generic_callback(
    listener: TcpListener,
    port: u16,
) -> Result<HashMap<String, String>> {
    let (mut stream, _) = listener
        .accept()
        .await
        .context("Failed to accept connection")?;

    let mut reader = BufReader::new(&mut stream);
    let mut http_request = String::new();
    reader
        .read_line(&mut http_request)
        .await
        .context("Failed to read HTTP request")?;

    stream
        .write_all(SUCCESS_RESPONSE.as_bytes())
        .await
        .context("Failed to write HTTP response")?;
    stream
        .flush()
        .await
        .context("Failed to flush HTTP response")?;

    let path = http_request
        .split_whitespace()
        .nth(1)
        .ok_or_else(|| anyhow!("Invalid HTTP request format"))?;

    let callback_url = format!("http://localhost:{}{}", port, path);
    let url = Url::parse(&callback_url).context("Failed to parse callback URL")?;

    let params: HashMap<String, String> = url
        .query_pairs()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();

    Ok(params)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_oauth_callback_params() {
        let params = parse_oauth_callback_params(
            8080,
            "GET /callback?code=auth-code&state=csrf-state HTTP/1.1\r\n",
        )
        .unwrap();

        assert_eq!(params.code, "auth-code");
        assert_eq!(params.state, "csrf-state");
    }

    #[test]
    fn surfaces_oauth_provider_error_and_description() {
        let err = parse_oauth_callback_params(
            8080,
            "GET /callback?error=access_denied&error_description=User%20cancelled HTTP/1.1\r\n",
        )
        .err()
        .unwrap();

        assert_eq!(
            err.to_string(),
            "OAuth provider returned access_denied: User cancelled"
        );
    }

    #[test]
    fn surfaces_oauth_provider_error_without_description() {
        let err =
            parse_oauth_callback_params(8080, "GET /callback?error=access_denied HTTP/1.1\r\n")
                .err()
                .unwrap();

        assert_eq!(err.to_string(), "OAuth provider returned access_denied");
    }

    #[test]
    fn errors_when_code_or_state_missing() {
        let missing_code =
            parse_oauth_callback_params(8080, "GET /callback?state=csrf-state HTTP/1.1\r\n")
                .err()
                .unwrap();
        assert!(
            missing_code
                .to_string()
                .contains("Authorization code not found")
        );

        let missing_state =
            parse_oauth_callback_params(8080, "GET /callback?code=auth-code HTTP/1.1\r\n")
                .err()
                .unwrap();
        assert!(missing_state.to_string().contains("State not found"));
    }
}
