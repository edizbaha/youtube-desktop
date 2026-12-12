fn main() {
    #[cfg(windows)]
    {
        let mut res = winres::WindowsResource::new();
        res.set_icon("assets/youtube.ico");
        res.set("ProductName", "Youtube");
        res.set("FileDescription", "Youtube");
        res.set("InternalName", "Youtube");
        res.set("OriginalFilename", "Youtube.exe");
        res.compile().expect("Failed to compile Windows resources");
    }
}
