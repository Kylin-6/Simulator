//! Browser-side traffic stays on loopback. Only the fixed room endpoint
//! from the invitation can use the installed client certificate.
use super::*;
use futures_util::{SinkExt, StreamExt};
use hyper_util::rt::TokioIo;
use std::{net::SocketAddrV4, path::Path as FilePath};
use tokio_rustls::{
    rustls::{
        self,
        pki_types::{pem::PemObject, CertificateDer, PrivateKeyDer},
        RootCertStore,
    },
    TlsAcceptor, TlsConnector,
};
use tokio_tungstenite::tungstenite::{client::IntoClientRequest, Message as Remote};
type ResultNet<T> = Result<T, Box<dyn std::error::Error + Send + Sync>>;
const PROTOCOL: &str = "ARTINX-SOUL/1";
struct Upstream {
    addr: SocketAddrV4,
    tls: Option<TlsConnector>,
    cookie: String,
    config: V,
}
trait Wire: tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin + Send {}
impl<T: tokio::io::AsyncRead + tokio::io::AsyncWrite + Unpin + Send> Wire for T {}
impl Upstream {
    fn origin(&self) -> String {
        format!(
            "{}://{}",
            if self.tls.is_some() { "https" } else { "http" },
            self.addr
        )
    }
    async fn dial(&self) -> ResultNet<Box<dyn Wire>> {
        let tcp = tokio::net::TcpStream::connect(self.addr).await?;
        tcp.set_nodelay(true)?;
        if let Some(tls) = &self.tls {
            Ok(Box::new(tls.connect((*self.addr.ip()).into(), tcp).await?))
        } else {
            Ok(Box::new(tcp))
        }
    }
    async fn http(
        &self,
        path: &str,
        body: Option<Vec<u8>>,
    ) -> ResultNet<(StatusCode, axum::http::HeaderMap, Vec<u8>)> {
        let (mut tx, connection) =
            hyper::client::conn::http1::handshake(TokioIo::new(self.dial().await?)).await?;
        tokio::spawn(async move {
            let _ = connection.await;
        });
        let mut r = hyper::Request::builder()
            .uri(path)
            .method(if body.is_some() { "POST" } else { "GET" })
            .header("host", self.addr.to_string())
            .header("origin", self.origin())
            .header("cookie", &self.cookie);
        if body.is_some() {
            r = r.header(
                "content-type",
                if path == "/api/room/access" {
                    "application/x-www-form-urlencoded"
                } else {
                    "application/json"
                },
            )
        }
        let res = tx
            .send_request(r.body(axum::body::Body::from(body.unwrap_or_default()))?)
            .await?;
        let (parts, b) = res.into_parts();
        Ok((
            parts.status,
            parts.headers,
            axum::body::to_bytes(axum::body::Body::new(b), 8 * 1024 * 1024)
                .await?
                .to_vec(),
        ))
    }
    async fn join(q: &V, cloud: bool) -> ResultNet<Self> {
        let (addr, tls, code) = if cloud {
            let root = if FilePath::new("scripts/cloud-address.txt").is_file() {
                FilePath::new(".")
            } else {
                FilePath::new(".soul_data/cloud")
            };
            let url = fs::read_to_string(root.join("scripts/cloud-address.txt"))?;
            let addr = url
                .trim()
                .strip_prefix("https://")
                .and_then(|x| x.strip_suffix('/'))
                .ok_or("地址无效")?
                .parse::<SocketAddrV4>()?;
            let invitation = fs::read(root.join("room.artinx"))?;
            if !invitation.starts_with(b"ARTINX-ROOM-2\n") {
                return Err("请更新队内联机包".into());
            }
            let code = q["code"].as_str().unwrap_or("");
            if !q.is_null() && (code.is_empty() || code.chars().count() > 64) {
                return Err("请输入房间密码".into());
            }
            let mut roots = RootCertStore::empty();
            roots.add(CertificateDer::from_pem_file(
                root.join("scripts/server.crt"),
            )?)?;
            let cfg = rustls::ClientConfig::builder()
                .with_root_certificates(roots)
                .with_client_auth_cert(
                    vec![CertificateDer::from_pem_slice(&invitation)?],
                    PrivateKeyDer::from_pem_slice(&invitation)?,
                )?;
            (
                addr,
                Some(TlsConnector::from(Arc::new(cfg))),
                Some(code.to_owned()),
            )
        } else {
            let addr = q["url"]
                .as_str()
                .and_then(|u| u.strip_prefix("http://"))
                .and_then(|x| x.strip_suffix('/'))
                .ok_or("地址无效")?
                .parse::<SocketAddrV4>()?;
            if !addr.ip().is_private() {
                return Err("请填写局域网或训练私网的房间地址。".into());
            }
            (addr, None, None)
        };
        let mut dest = Self {
            addr,
            tls,
            cookie: String::new(),
            config: V::Null,
        };
        if let Some(code) = code.filter(|s| !s.is_empty()) {
            let encoded = form_urlencoded::Serializer::new(String::new())
                .append_pair("code",&code).finish().into_bytes();
            let (status,h,_) = dest.http("/api/room/access", Some(encoded)).await?;
            if status != 303 {
                return Err("房间准入失败".into());
            }
            dest.cookie = h
                .get("set-cookie")
                .ok_or("未获得凭据")?
                .to_str()?
                .split(';')
                .next()
                .unwrap()
                .to_owned()
        }
        let (status, _, data) = dest.http("/api/lan/room", None).await?;
        let room: V = serde_json::from_slice(&data)?;
        if status != 200
            || room["game"] != PROTOCOL
            || (!q["instance"].is_null() && q["instance"] != room["instance"])
        {
            return Err("房间已更换".into());
        }
        if cloud && q.is_null() {
            dest.config = json!({"room":room});
            return Ok(dest);
        }
        let (status, _, data) = dest.http("/api/lan/client", None).await?;
        dest.config = serde_json::from_slice(&data)?;
        if status != 200 || dest.config["build"] != build()? {
            return Err("资源版本不匹配".into());
        }
        dest.config["room"] = room;
        Ok(dest)
    }
}
pub(super) fn build() -> ResultNet<String> {
    Ok(fs::read_to_string("frontend/dist/build.txt")?
        .trim()
        .to_string())
}
async fn relay(mut ws: WebSocket, dest: Arc<Upstream>, path: String) -> ResultNet<()> {
    let mut req = format!("ws://{}/api/{}", dest.addr, path).into_client_request()?;
    req.headers_mut().insert("origin", dest.origin().parse()?);
    req.headers_mut().insert("cookie", dest.cookie.parse()?);
    let (mut other, _) = tokio_tungstenite::client_async(req, dest.dial().await?).await?;
    loop {
        tokio::select! {
        msg=ws.recv()=>match msg{Some(Ok(Message::Text(s)))=>other.send(Remote::Text(s.to_string().into())).await?,Some(Ok(Message::Ping(_)|Message::Pong(_)))=>(),_=>break},
        msg=other.next()=>match msg{Some(Ok(Remote::Text(s)))=>ws.send(Message::Text(s.to_string().into())).await?,Some(Ok(Remote::Ping(_)|Remote::Pong(_)))=>(),_=>break}
        }
    }
    Ok(())
}
pub async fn connect(q: V, cloud: bool) -> ResultNet<u16> {
    let dest =
        Arc::new(tokio::time::timeout(Duration::from_secs(12), Upstream::join(&q, cloud)).await??);
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", 0)).await?;
    let addr = listener.local_addr()?;
    let mut r = Router::new();
    for path in ["drive/ws", "drive/input", "lan/watch"] {
        r = r.route(
            &format!("/api/{path}"),
            get(
                move |State(d): State<Arc<Upstream>>, ws: WebSocketUpgrade| async move {
                    ws.max_message_size(600000).on_upgrade(move |s| async move {
                        let _ = relay(s, d, path.into()).await;
                    })
                },
            ),
        );
    }
    let r = r
        .route(
            "/api/{*path}",
            get(
                |State(d): State<Arc<Upstream>>, Path(path): Path<String>| async move {
                    match path.as_str() {
                        "health" => Json(d.config["health"].clone()).into_response(),
                        "drive/models" => Json(d.config["models"].clone()).into_response(),
                        "custom-models" | "matches" => Json(json!([])).into_response(),
                        _ => StatusCode::NOT_FOUND.into_response(),
                    }
                },
            )
            .post(forward),
        )
        .route(
            "/api/drive/input",
            axum::routing::post(
                |State(d): State<Arc<Upstream>>, body: axum::body::Bytes| async move {
                    forward(State(d), Path("drive/input".to_string()), body).await
                },
            ),
        )
        .fallback_service(tower_http::services::ServeDir::new("frontend/dist"))
        .with_state(dest)
        .layer(axum::middleware::from_fn(
            move |req: axum::extract::Request, next: axum::middleware::Next| async move {
                if !valid(&req, addr, false) {
                    return StatusCode::FORBIDDEN.into_response();
                }
                next.run(req).await
            },
        ));
    tokio::spawn(async move {
        let _ = axum::serve(listener, r).await;
    });
    announce("player", addr.port());
    Ok(addr.port())
}
async fn forward(
    State(d): State<Arc<Upstream>>,
    Path(path): Path<String>,
    body: axum::body::Bytes,
) -> Response {
    if !matches!(
        path.as_str(),
        "lan/join"
            | "lan/ready"
            | "lan/leave"
            | "lan/state"
            | "lan/start"
            | "lan/desk"
            | "lan/ruling"
            | "drive/input"
            | "drive/control"
            | "drive/armor"
            | "commander"
            | "highlights"
    ) {
        return StatusCode::FORBIDDEN.into_response();
    }
    match tokio::time::timeout(
        Duration::from_secs(9),
        d.http(&format!("/api/{path}"), Some(body.to_vec())),
    )
    .await
    {
        Ok(Ok((code, _, bytes))) => {
            (code, [("content-type", "application/json")], bytes).into_response()
        }
        _ => StatusCode::BAD_GATEWAY.into_response(),
    }
}
pub fn valid(req: &axum::extract::Request, addr: std::net::SocketAddr, tls: bool) -> bool {
    let h = req.headers();
    let host = h
        .get("host")
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    if host != addr.to_string()
        && !(addr.ip().is_loopback() && host == format!("localhost:{}", addr.port()))
    {
        return false;
    }
    if let Some(o) = h.get("origin") {
        return *o == format!("{}://{host}", if tls { "https" } else { "http" });
    }
    !tls && h
        .get("sec-fetch-site")
        .is_none_or(|v| v == "same-origin" || v == "none" || req.uri().path() == "/")
}
pub async fn local(Path(path): Path<String>, Json(q): Json<V>) -> Response {
    if path == "hosting" {
        let Ok(ip) = q["ip"].as_str().unwrap_or("").parse::<std::net::Ipv4Addr>() else {
            return StatusCode::BAD_REQUEST.into_response();
        };
        if !addresses().contains(&ip) {
            return StatusCode::FORBIDDEN.into_response();
        }
        let Ok(exe) = std::env::current_exe() else {
            return StatusCode::INTERNAL_SERVER_ERROR.into_response();
        };
        if std::process::Command::new(exe)
            .args(["--dedicated", "--host", &ip.to_string()])
            .spawn()
            .is_ok()
        {
            for _ in 0..40 {
                if tokio::net::TcpStream::connect(("127.0.0.1", 62717))
                    .await
                    .is_ok()
                {
                    announce("host", 62717);
                    return Json(json!({"ok":true,"port":62717})).into_response();
                }
                tokio::time::sleep(Duration::from_millis(100)).await
            }
        }
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    }
    if !matches!(path.as_str(), "connect" | "cloud/connect") {
        return StatusCode::NOT_FOUND.into_response();
    }
    match connect(q, path == "cloud/connect").await {
        Ok(port) => Json(json!({"port":port})).into_response(),
        Err(_) => reply(Err(
            "未能连接房间，请检查玩家端口、网络和 HTTPS 证书。".into()
        )),
    }
}
pub fn addresses() -> Vec<std::net::Ipv4Addr> {
    let mut out = vec![];
    if let Ok(interfaces) = if_addrs::get_if_addrs() {
        for i in interfaces {
            if let std::net::IpAddr::V4(ip) = i.ip() {
                if ip.is_private() && !out.contains(&ip) {
                    out.push(ip)
                }
            }
        }
    }
    out
}
pub async fn status(Path(path): Path<String>) -> Response {
    match path.as_str(){
 "hosting"=>Json(json!({"addresses":addresses(),"running":tokio::net::TcpStream::connect(("127.0.0.1",62717)).await.is_ok()})).into_response(),
 "rooms"=>Json(json!({"available":true,"rooms":rooms()})).into_response(),
 "cloud"=>{let enabled=FilePath::new("scripts/cloud-address.txt").is_file()||FilePath::new(".soul_data/cloud/scripts/cloud-address.txt").is_file();
 let mut v=json!({"enabled":enabled,"online":false});
 if enabled{if let Ok(Ok(d))=tokio::time::timeout(Duration::from_secs(4),Upstream::join(&V::Null,true)).await{v=d.config["room"].clone();v["enabled"]=json!(true);v["online"]=json!(true)}}
 Json(v).into_response()},
 _=>StatusCode::NOT_FOUND.into_response()
 }
}
static ROOMS: LazyLock<Mutex<Vec<(Instant, V)>>> = LazyLock::new(Default::default);
fn rooms() -> V {
    let mut list = ROOMS.lock().unwrap();
    list.retain(|(t, _)| t.elapsed().as_millis() < 3500);
    json!(list.iter().map(|(_, v)| v).collect::<Vec<_>>())
}
pub fn discover() {
    std::thread::spawn(|| {
        let Ok(sock) = std::net::UdpSocket::bind(("0.0.0.0", 62718)) else {
            return;
        };
        let local = addresses();
        for ip in &local {
            let _ = sock.join_multicast_v4(&"239.255.27.27".parse().unwrap(), ip);
        }
        let mut buf = [0; 128];
        let n = PROTOCOL.len();
        while let Ok((len, from)) = sock.recv_from(&mut buf) {
            let std::net::IpAddr::V4(ip) = from.ip() else {
                continue;
            };
            if !ip.is_private() || len != n + 13 || &buf[..n] != PROTOCOL.as_bytes() {
                continue;
            }
            let port = u16::from_be_bytes([buf[n], buf[n + 1]]);
            let (used, capacity, flag) = (buf[n + 2], buf[n + 3], buf[n + 4]);
            if port == 0
                || used > capacity
                || !(1..=10).contains(&capacity)
                || flag > 3
                || flag & 2 != 0 && local.contains(&ip)
            {
                continue;
            }
            let instance = buf[n + 5..len]
                .iter()
                .map(|b| format!("{b:02x}"))
                .collect::<String>();
            let mut list = ROOMS.lock().unwrap();
            list.retain(|(_, v)| v["instance"] != instance);
            if list.len() >= 64 {
                list.remove(0);
            }
            list.push((Instant::now(),json!({"instance":instance,"ip":ip,"port":port,"busy":flag&1!=0,"dedicated":flag&2!=0,"used":used,"capacity":capacity})));
        }
    });
}
pub fn advertise(app: Shared, host: std::net::Ipv4Addr, port: u16) {
    std::thread::spawn(move || {
        let Ok(sock) = std::net::UdpSocket::bind((host, 0)) else {
            return;
        };
        loop {
            let mut data = PROTOCOL.as_bytes().to_vec();
            data.extend(port.to_be_bytes());
            {
                let r = app.room.lock().unwrap();
                data.extend([
                    r.players.len() as u8,
                    10,
                    r.busy as u8 + 2 * r.dedicated as u8,
                ]);
            }
            data.extend(app.instance.to_be_bytes());
            let _ = sock.send_to(&data, ("239.255.27.27", 62718));
            std::thread::sleep(Duration::from_secs(1))
        }
    });
}
pub fn presence(app: &Shared) -> V {
    let r = app.room.lock().unwrap();
    json!({"game":PROTOCOL,"instance":format!("{:016x}",app.instance),"used":r.players.len(),"capacity":10,"busy":r.busy,"dedicated":r.dedicated})
}
pub fn client() -> V {
    let mut h = DATA["health"].clone();
    h["lan"] = json!(true);
    json!({"build":build().ok(),"health":h,"models":DATA["drive/models"],"local_static":false})
}
pub async fn secure(
    listener: tokio::net::TcpListener,
    router: Router,
    home: &FilePath,
    web: bool,
) -> ResultNet<()> {
    let builder = rustls::ServerConfig::builder();
    let builder = if web {
        builder.with_no_client_auth()
    } else {
        let mut roots = RootCertStore::empty();
        for cert in CertificateDer::pem_file_iter(home.join("players.crt"))? {
            roots.add(cert?)?;
        }
        builder.with_client_cert_verifier(
            rustls::server::WebPkiClientVerifier::builder(Arc::new(roots)).build()?,
        )
    };
    let cfg = builder.with_single_cert(
        CertificateDer::pem_file_iter(home.join("server.crt"))?.collect::<Result<Vec<_>, _>>()?,
        PrivateKeyDer::from_pem_file(home.join("server.key"))?,
    )?;
    let accept = TlsAcceptor::from(Arc::new(cfg));
    let limit = Arc::new(tokio::sync::Semaphore::new(128));
    loop {
        let (tcp, peer) = listener.accept().await?;
        let std::net::IpAddr::V4(ip) = peer.ip() else {
            continue;
        };
        tcp.set_nodelay(true)?;
        let Ok(guard) = limit.clone().try_acquire_owned() else {
            continue;
        };
        let accept = accept.clone();
        let service = hyper_util::service::TowerToHyperService::new(
            router.clone().layer(axum::Extension(ip)),
        );
        tokio::spawn(async move {
            let _guard = guard;
            if let Ok(Ok(stream)) =
                tokio::time::timeout(Duration::from_secs(6), accept.accept(tcp)).await
            {
                let _ = hyper::server::conn::http1::Builder::new()
                    .serve_connection(TokioIo::new(stream), service)
                    .with_upgrades()
                    .await;
            }
        });
    }
}
