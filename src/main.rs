#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::PathBuf;
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoop},
    window::{Icon, WindowBuilder},
};
use wry::{WebContext, WebViewBuilder};

const YOUTUBE_URL: &str = "https://www.youtube.com";
const ICON_RGBA: &[u8] = include_bytes!("../assets/icon_64.rgba");

fn load_icon() -> Option<Icon> {
    Icon::from_rgba(ICON_RGBA.to_vec(), 64, 64).ok()
}

fn data_dir() -> Option<PathBuf> {
    let base = std::env::var_os("LOCALAPPDATA")?;
    let path = PathBuf::from(base).join("Youtube");
    let _ = std::fs::create_dir_all(&path);
    Some(path)
}

fn main() -> wry::Result<()> {
    let event_loop = EventLoop::new();

    let mut builder = WindowBuilder::new()
        .with_title("Youtube")
        .with_inner_size(LogicalSize::new(1280.0, 720.0))
        .with_min_inner_size(LogicalSize::new(640.0, 360.0));

    if let Some(icon) = load_icon() {
        builder = builder.with_window_icon(Some(icon));
    }

    let window = builder
        .build(&event_loop)
        .expect("Failed to create window");

    let mut web_context = WebContext::new(data_dir());

    let _webview = WebViewBuilder::new_with_web_context(&mut web_context)
        .with_url(YOUTUBE_URL)
        .with_autoplay(true)
        .with_devtools(cfg!(debug_assertions))
        .build(&window)?;

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;

        if let Event::WindowEvent {
            event: WindowEvent::CloseRequested,
            ..
        } = event
        {
            *control_flow = ControlFlow::Exit;
        }
    });
}
