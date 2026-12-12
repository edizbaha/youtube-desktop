#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    fs::OpenOptions,
    io::Write,
    path::PathBuf,
};
use tao::{
    dpi::LogicalSize,
    event::{Event, StartCause, WindowEvent},
    event_loop::{ControlFlow, EventLoop},
    window::{Icon, WindowBuilder},
};
use wry::{NewWindowResponse, PageLoadEvent, WebContext, WebViewBuilder};

const YOUTUBE_URL: &str = "https://www.youtube.com/";
const ICON_RGBA: &[u8] = include_bytes!("../assets/icon_64.rgba");
const INJECT_JS: &str = include_str!("inject.js");

fn load_icon() -> Option<Icon> {
    Icon::from_rgba(ICON_RGBA.to_vec(), 64, 64).ok()
}

fn data_dir() -> Option<PathBuf> {
    let base = std::env::var_os("LOCALAPPDATA")?;
    let path = PathBuf::from(base).join("Youtube");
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

fn main() {
    log_line("=== Youtube v1.2.0 started ===");

    let event_loop = EventLoop::new();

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

    let webview = match WebViewBuilder::new_with_web_context(&mut web_context)
        .with_url(YOUTUBE_URL)
        .with_initialization_script(INJECT_JS)
        .with_autoplay(true)
        .with_devtools(true)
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
