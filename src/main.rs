#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    fs::OpenOptions,
    io::Write,
    path::PathBuf,
    process::Command,
    thread,
};
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use tao::{
    dpi::LogicalSize,
    event::{Event, StartCause, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy},
    window::{Icon, WindowBuilder},
};
use wry::{NewWindowResponse, PageLoadEvent, WebContext, WebViewBuilder};

const YOUTUBE_URL: &str = "https://www.youtube.com/";
const YTDLP_DOWNLOAD_URL: &str =
    "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe";
const ICON_RGBA: &[u8] = include_bytes!("../assets/icon_64.rgba");
const INJECT_JS: &str = include_str!("inject.js");

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug)]
enum UserEvent {
    Toast { message: String, color: String },
}

fn load_icon() -> Option<Icon> {
    Icon::from_rgba(ICON_RGBA.to_vec(), 64, 64).ok()
}

fn data_dir() -> Option<PathBuf> {
    let base = std::env::var_os("LOCALAPPDATA")?;
    let path = PathBuf::from(base).join("Youtube");
    let _ = std::fs::create_dir_all(&path);
    Some(path)
}

fn downloads_dir() -> Option<PathBuf> {
    let base = std::env::var_os("USERPROFILE")?;
    let path = PathBuf::from(base).join("Downloads").join("Youtube");
    let _ = std::fs::create_dir_all(&path);
    Some(path)
}

fn log_line(msg: &str) {
    if let Some(dir) = data_dir() {
        let log_path = dir.join("app.log");
        if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(log_path) {
            let _ = writeln!(f, "{msg}");
        }
    }
}

fn send_toast(proxy: &EventLoopProxy<UserEvent>, message: impl Into<String>, color: &str) {
    let _ = proxy.send_event(UserEvent::Toast {
        message: message.into(),
        color: color.to_string(),
    });
}

fn js_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '\n' => out.push_str("\\n"),
            '\r' => {}
            _ => out.push(ch),
        }
    }
    out
}

fn is_valid_youtube_url(url: &str) -> bool {
    url.starts_with("https://www.youtube.com/")
        || url.starts_with("https://youtube.com/")
        || url.starts_with("https://m.youtube.com/")
        || url.starts_with("https://youtu.be/")
}

fn new_silent_command(program: impl AsRef<std::ffi::OsStr>) -> Command {
    let mut cmd = Command::new(program);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

fn ensure_yt_dlp(proxy: &EventLoopProxy<UserEvent>) -> Option<PathBuf> {
    // 1. Check PATH
    if let Ok(status) = new_silent_command("yt-dlp").arg("--version").status() {
        if status.success() {
            return Some(PathBuf::from("yt-dlp"));
        }
    }

    // 2. Check next to executable
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let candidate = dir.join("yt-dlp.exe");
            if candidate.exists() {
                return Some(candidate);
            }
        }
    }

    // 3. Check %LOCALAPPDATA%\Youtube\yt-dlp.exe
    let local_bin = data_dir()?.join("yt-dlp.exe");
    if local_bin.exists() {
        return Some(local_bin);
    }

    // 4. Download automatically using built-in curl.exe
    send_toast(proxy, "yt-dlp indiriliyor (ilk seferlik)...", "#008fd6");
    log_line("downloading yt-dlp.exe via curl.exe");
    let status = new_silent_command("curl.exe")
        .args(["-L", "-sS", "-o"])
        .arg(&local_bin)
        .arg(YTDLP_DOWNLOAD_URL)
        .status();

    match status {
        Ok(st) if st.success() && local_bin.exists() => {
            log_line("yt-dlp.exe downloaded ok");
            Some(local_bin)
        }
        Ok(st) => {
            log_line(&format!("yt-dlp download failed: {st}"));
            let _ = std::fs::remove_file(&local_bin);
            None
        }
        Err(err) => {
            log_line(&format!("yt-dlp download error: {err:?}"));
            None
        }
    }
}

fn start_download(proxy: EventLoopProxy<UserEvent>, mode: String, url: String) {
    thread::spawn(move || {
        if !is_valid_youtube_url(&url) {
            send_toast(&proxy, "Geçerli bir YouTube video bağlantısı bulunamadı.", "#ff4444");
            return;
        }

        let Some(yt_dlp) = ensure_yt_dlp(&proxy) else {
            send_toast(&proxy, "yt-dlp bulunamadı veya indirilemedi.", "#ff4444");
            return;
        };

        let Some(out_dir) = downloads_dir() else {
            send_toast(&proxy, "İndirilenler klasörü açılamadı.", "#ff4444");
            return;
        };

        let is_audio = mode == "audio";
        send_toast(
            &proxy,
            if is_audio {
                "Ses (MP3) indiriliyor..."
            } else {
                "Video (MP4) indiriliyor..."
            },
            "#ff9900",
        );
        log_line(&format!("yt-dlp start mode={mode} url={url}"));

        let mut cmd = new_silent_command(&yt_dlp);
        cmd.arg("--no-playlist")
            .arg("-P")
            .arg(&out_dir)
            .args(["-o", "%(title)s.%(ext)s"]);

        if is_audio {
            cmd.args(["-x", "--audio-format", "mp3"]);
        } else {
            cmd.args([
                "-f",
                "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best",
            ]);
        }

        cmd.arg(&url);

        match cmd.output() {
            Ok(out) if out.status.success() => {
                log_line("yt-dlp finished ok");
                send_toast(
                    &proxy,
                    "İndirme tamamlandı → İndirilenler\\Youtube",
                    "#00d400",
                );
            }
            Ok(out) => {
                let err_txt = String::from_utf8_lossy(&out.stderr);
                log_line(&format!("yt-dlp failed: {}", err_txt.trim()));
                send_toast(&proxy, "İndirme hatası! (app.log'a bakın)", "#ff4444");
            }
            Err(err) => {
                log_line(&format!("yt-dlp spawn error: {err:?}"));
                send_toast(&proxy, "yt-dlp çalıştırılamadı.", "#ff4444");
            }
        }
    });
}

fn main() {
    log_line("=== Youtube v1.3.0 started ===");

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    let mut builder = WindowBuilder::new()
        .with_title("Youtube")
        .with_inner_size(LogicalSize::new(1280.0, 720.0))
        .with_min_inner_size(LogicalSize::new(640.0, 360.0))
        .with_visible(true);

    if let Some(icon) = load_icon() {
        builder = builder.with_window_icon(Some(icon));
    }

    let window = builder
        .build(&event_loop)
        .expect("Failed to create window");

    let mut web_context = WebContext::new(data_dir());
    let ipc_proxy = proxy.clone();

    let webview = match WebViewBuilder::new_with_web_context(&mut web_context)
        .with_url(YOUTUBE_URL)
        .with_initialization_script(INJECT_JS)
        .with_autoplay(true)
        .with_devtools(true)
        .with_ipc_handler(move |req| {
            let body = req.body();
            if let Some(rest) = body.strip_prefix("download|") {
                if let Some((mode, url)) = rest.split_once('|') {
                    start_download(ipc_proxy.clone(), mode.to_string(), url.to_string());
                }
            }
        })
        .with_new_window_req_handler(|url, _features| {
            log_line(&format!("new_window: {url}"));
            NewWindowResponse::Allow
        })
        .with_on_page_load_handler(|event, url| {
            let phase = match event {
                PageLoadEvent::Started => "started",
                PageLoadEvent::Finished => "finished",
            };
            log_line(&format!("page_{phase}: {url}"));
        })
        .build(&window)
    {
        Ok(wv) => {
            log_line("webview created ok");
            wv
        }
        Err(err) => {
            log_line(&format!("webview build error: {err:?}"));
            return;
        }
    };

    let mut did_initial_nav_check = false;

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        match event {
            Event::NewEvents(StartCause::Init) => {
                if !did_initial_nav_check {
                    did_initial_nav_check = true;
                    match webview.url() {
                        Ok(current) => {
                            log_line(&format!("init url: {current}"));
                            if current.is_empty() || current == "about:blank" {
                                if let Err(e) = webview.load_url(YOUTUBE_URL) {
                                    log_line(&format!("fallback load_url error: {e:?}"));
                                } else {
                                    log_line("fallback load_url triggered");
                                }
                            }
                        }
                        Err(e) => {
                            log_line(&format!("init url read error: {e:?}"));
                            let _ = webview.load_url(YOUTUBE_URL);
                        }
                    }
                }
            }
            Event::UserEvent(UserEvent::Toast { message, color }) => {
                let js = format!(
                    "window.__YT_DESKTOP_TOAST__ && window.__YT_DESKTOP_TOAST__(\"{}\", \"{}\");",
                    js_escape(&message),
                    js_escape(&color)
                );
                let _ = webview.evaluate_script(&js);
            }
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                log_line("window close requested");
                *control_flow = ControlFlow::Exit;
            }
            _ => {}
        }
    });
}
