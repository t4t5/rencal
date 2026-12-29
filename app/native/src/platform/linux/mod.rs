pub mod annotate;
pub mod omarchy;

#[cfg(target_os = "linux")]
pub(super) fn needs_native_decorations() -> bool {
    let Ok(desktop) = std::env::var("XDG_CURRENT_DESKTOP") else {
        return false;
    };
    const STACKING_WMS: &[&str] = &[
        "GNOME",
        "KDE",
        "XFCE",
        "X-CINNAMON",
        "CINNAMON",
        "MATE",
        "LXQT",
        "LXDE",
        "PANTHEON",
        "BUDGIE",
        "UNITY",
        "DEEPIN",
    ];
    let desktop_upper = desktop.to_uppercase();
    STACKING_WMS.iter().any(|wm| desktop_upper.contains(wm))
}

/// Assume connectivity on hosts without Linux routing tables.
pub fn is_online() -> bool {
    has_default_route(
        &std::fs::read_to_string("/proc/net/route").unwrap_or_default(),
        &std::fs::read_to_string("/proc/net/ipv6_route").unwrap_or_default(),
    ) || !std::path::Path::new("/proc/net/route").exists()
}

/// Whether either routing table of `/proc/net` has a default route. Loopback's
/// IPv6 table always has an unreachable one.
fn has_default_route(ipv4: &str, ipv6: &str) -> bool {
    let v4 = ipv4
        .lines()
        .skip(1)
        .any(|line| line.split_whitespace().nth(1) == Some("00000000"));
    let v6 = ipv6.lines().any(|line| {
        let fields: Vec<&str> = line.split_whitespace().collect();
        fields
            .first()
            .is_some_and(|dest| dest.bytes().all(|b| b == b'0'))
            && fields.get(1) == Some(&"00")
            && fields.last() != Some(&"lo")
    });
    v4 || v6
}

#[cfg(test)]
mod tests {
    use super::has_default_route;

    const V4_HEADER: &str = "Iface\tDestination\tGateway\n";
    const V6_LO: &str = "00000000000000000000000000000000 00 00000000000000000000000000000000 00 00000000000000000000000000000000 ffffffff 00000001 00000000 00200200 lo\n";

    #[test]
    fn a_default_route_means_online() {
        let v4 = format!("{V4_HEADER}wlan0\t00000000\t0101A8C0\n");
        assert!(has_default_route(&v4, ""));
        let v6 = V6_LO.replace(" lo", " wlan0");
        assert!(has_default_route(V4_HEADER, &v6));
    }

    #[test]
    fn local_routes_mean_offline() {
        let v4 = format!("{V4_HEADER}wlan0\t0001A8C0\t00000000\n");
        assert!(!has_default_route(&v4, V6_LO));
    }
}
