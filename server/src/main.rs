use orbyn_recap_server::{Config, app};
use std::net::SocketAddr;

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "orbyn_recap_server=info,tower_http=warn".into()),
        )
        .init();

    let config = Config::from_env();
    if config.github_token.is_none() {
        tracing::warn!("GITHUB_TOKEN is not set: every recap request will fail with 503");
    }
    if config.trust_proxy {
        tracing::info!("TRUST_PROXY=1: client addresses come from X-Forwarded-For");
    }

    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8787);
    let bind_all = std::env::var("BIND_ALL").is_ok_and(|v| v == "1");
    let ip = if bind_all {
        [0, 0, 0, 0]
    } else {
        [127, 0, 0, 1]
    };
    let addr = SocketAddr::from((ip, port));
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("bind port");
    tracing::info!("Orbyn Recap on http://{addr}");
    axum::serve(
        listener,
        app(config).into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown())
    .await
    .expect("server runs");
}

/// Resolves on Ctrl-C or, for containers, SIGTERM.
async fn shutdown() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let term = async {
        if let Ok(mut s) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            s.recv().await;
        }
    };
    #[cfg(not(unix))]
    let term = std::future::pending::<()>();
    tokio::select! { _ = ctrl_c => {}, _ = term => {} }
}
