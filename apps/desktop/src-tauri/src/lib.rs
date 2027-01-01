use tauri::webview::NewWindowResponse;
use tauri::{Manager, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

// The window only shows the studio; links to anywhere else open in the default browser.
fn is_studio(url: &Url) -> bool {
    match url.scheme() {
        "tauri" | "about" | "blob" | "data" | "asset" | "ipc" => true,
        "http" | "https" => matches!(
            url.host_str(),
            Some(
                "localhost" | "127.0.0.1" | "tauri.localhost" | "ipc.localhost" | "asset.localhost"
            )
        ),
        _ => false,
    }
}

fn open_outside(app: &tauri::AppHandle, url: &Url) {
    if matches!(url.scheme(), "http" | "https" | "mailto") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

// The session token for one account server, kept in the system keychain.
#[cfg(not(debug_assertions))]
mod token_store {
    fn entry(server: &str) -> Result<keyring::Entry, String> {
        keyring::Entry::new("net.ethen.sprocket", server).map_err(|e| e.to_string())
    }

    pub fn get(_app: &tauri::AppHandle, server: &str) -> Result<Option<String>, String> {
        match entry(server)?.get_password() {
            Ok(token) => Ok(Some(token)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    pub fn set(_app: &tauri::AppHandle, server: &str, token: Option<String>) -> Result<(), String> {
        let entry = entry(server)?;
        match token {
            Some(token) => entry.set_password(&token).map_err(|e| e.to_string()),
            None => match entry.delete_credential() {
                Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
                Err(e) => Err(e.to_string()),
            },
        }
    }
}

// Each dev build is signed anew, so macOS would ask for the keychain password on every rebuild;
// dev builds keep the token in a file only this user can read instead.
#[cfg(debug_assertions)]
mod token_store {
    use std::path::PathBuf;
    use tauri::Manager;

    fn path(app: &tauri::AppHandle, server: &str) -> Result<PathBuf, String> {
        let name: String = server
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
            .collect();
        let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
        Ok(dir.join("dev-tokens").join(name))
    }

    pub fn get(app: &tauri::AppHandle, server: &str) -> Result<Option<String>, String> {
        match std::fs::read_to_string(path(app, server)?) {
            Ok(token) => Ok(Some(token)),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    pub fn set(app: &tauri::AppHandle, server: &str, token: Option<String>) -> Result<(), String> {
        let path = path(app, server)?;
        let Some(token) = token else {
            return match std::fs::remove_file(&path) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
                _ => Ok(()),
            };
        };
        let dir = path.parent().expect("token path has a folder");
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700));
        }
        std::fs::write(&path, token).map_err(|e| e.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
        }
        Ok(())
    }
}

#[tauri::command]
fn account_token(app: tauri::AppHandle, server: String) -> Result<Option<String>, String> {
    token_store::get(&app, &server)
}

#[tauri::command]
fn set_account_token(
    app: tauri::AppHandle,
    server: String,
    token: Option<String>,
) -> Result<(), String> {
    token_store::set(&app, &server, token)
}

// The page has settled what quitting would lose, so nothing asks again on the way out.
static QUITTING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    QUITTING.store(true, std::sync::atomic::Ordering::SeqCst);
    app.exit(0);
}

// macOS asks the app before quitting from the Dock or at log out, and tao doesn't answer, so the
// app would quit with unsaved work. The page answers instead, as it does for the close button.
#[cfg(target_os = "macos")]
mod quit_guard {
    use objc2::runtime::{AnyObject, Imp, Sel};
    use objc2::{class, msg_send, sel};
    use std::sync::atomic::Ordering;
    use std::sync::OnceLock;
    use tauri::{AppHandle, Emitter, Manager};

    static APP: OnceLock<AppHandle> = OnceLock::new();
    const TERMINATE_CANCEL: usize = 0;
    const TERMINATE_NOW: usize = 1;

    extern "C-unwind" fn should_terminate(_: *mut AnyObject, _: Sel, _: *mut AnyObject) -> usize {
        let Some(app) = APP.get() else {
            return TERMINATE_NOW;
        };
        if super::QUITTING.load(Ordering::SeqCst) || app.get_webview_window("main").is_none() {
            return TERMINATE_NOW;
        }
        let _ = app.emit_to("main", "quit-requested", ());
        TERMINATE_CANCEL
    }

    pub fn install(app: &AppHandle) {
        let _ = APP.set(app.clone());
        unsafe {
            let ns_app: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
            let delegate: *mut AnyObject = msg_send![ns_app, delegate];
            let Some(delegate) = delegate.as_ref() else {
                return;
            };
            let imp: Imp = std::mem::transmute(
                should_terminate as extern "C-unwind" fn(_, _, _) -> usize,
            );
            objc2::ffi::class_addMethod(
                delegate.class() as *const _ as *mut _,
                sel!(applicationShouldTerminate:),
                imp,
                c"Q@:@".as_ptr(),
            );
        }
    }
}

// The main window stays hidden until the studio has drawn, so it opens ready instead of blank.
#[tauri::command]
fn studio_ready(app: tauri::AppHandle) {
    show_main(&app);
}

fn show_main(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if !window.is_visible().unwrap_or(true) {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}

// The studio pops a tab out with window.open("/popout.html?window=<id>"); its window shares the page.
fn popout_label(url: &Url) -> Option<String> {
    if !is_studio(url) || url.path() != "/popout.html" {
        return None;
    }
    let id = url.query_pairs().find(|(key, _)| key == "window")?.1;
    let id: String = id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .collect();
    (!id.is_empty()).then(|| format!("popout-{id}"))
}

// WebKit ignores the page closing a window it opened, so the studio asks here.
#[tauri::command]
fn close_popout(app: tauri::AppHandle, id: String) {
    if let Some(window) = app.get_webview_window(&format!("popout-{id}")) {
        let _ = window.destroy();
    }
}

// tao never opts windows into fullscreen, so the green button and View › Enter Full Screen
// depended on AppKit's guess; say so outright, as Electron does.
#[cfg(target_os = "macos")]
fn allow_fullscreen(window: &tauri::WebviewWindow) {
    use objc2::{msg_send, runtime::AnyObject};
    const FULL_SCREEN_PRIMARY: usize = 1 << 7;
    let Ok(ns_window) = window.ns_window() else {
        return;
    };
    let ns_window = ns_window as *mut AnyObject;
    unsafe {
        let behavior: usize = msg_send![ns_window, collectionBehavior];
        let _: () = msg_send![ns_window, setCollectionBehavior: behavior | FULL_SCREEN_PRIMARY];
    }
}

#[tauri::command]
fn set_interface_zoom(window: tauri::WebviewWindow, zoom: f64) {
    let _ = window.set_zoom(zoom);
    #[cfg(target_os = "macos")]
    if let Ok(ns_window) = window.ns_window() {
        let ns_window = ns_window as usize;
        let _ = window.run_on_main_thread(move || traffic_lights::set_zoom(ns_window, zoom));
    }
}

// Like VS Code, the traffic lights stay centered in the top bar as the studio zooms. Tauri can only
// place them at launch, so they're placed here, and again whenever AppKit puts them back.
#[cfg(target_os = "macos")]
mod traffic_lights {
    use block2::RcBlock;
    use objc2::encode::{Encode, Encoding};
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    use std::cell::Cell;
    use std::ptr::NonNull;

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Point {
        x: f64,
        y: f64,
    }
    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Size {
        width: f64,
        height: f64,
    }
    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Rect {
        origin: Point,
        size: Size,
    }
    unsafe impl Encode for Point {
        const ENCODING: Encoding = Encoding::Struct("CGPoint", &[f64::ENCODING, f64::ENCODING]);
    }
    unsafe impl Encode for Size {
        const ENCODING: Encoding = Encoding::Struct("CGSize", &[f64::ENCODING, f64::ENCODING]);
    }
    unsafe impl Encode for Rect {
        const ENCODING: Encoding = Encoding::Struct("CGRect", &[Point::ENCODING, Size::ENCODING]);
    }

    #[link(name = "AppKit", kind = "framework")]
    extern "C" {
        static NSWindowDidResizeNotification: *const AnyObject;
        static NSWindowDidExitFullScreenNotification: *const AnyObject;
    }

    // The studio's top bar is h-10, with the buttons 14px in, at 100%.
    const BAR: f64 = 40.0;
    const LEFT: f64 = 14.0;
    const FULL_SCREEN: usize = 1 << 14;

    thread_local! {
        static ZOOM: Cell<f64> = const { Cell::new(1.0) };
    }

    pub fn watch(ns_window: usize) {
        let window = ns_window as *mut AnyObject;
        for name in unsafe {
            [
                NSWindowDidResizeNotification,
                NSWindowDidExitFullScreenNotification,
            ]
        } {
            let block = RcBlock::new(move |_note: NonNull<AnyObject>| unsafe { place(window) });
            unsafe {
                let center: *mut AnyObject = msg_send![class!(NSNotificationCenter), defaultCenter];
                let _: *mut AnyObject = msg_send![
                    center,
                    addObserverForName: name,
                    object: window,
                    queue: std::ptr::null::<AnyObject>(),
                    usingBlock: &*block
                ];
            }
        }
        unsafe { place(window) };
    }

    pub fn set_zoom(ns_window: usize, zoom: f64) {
        ZOOM.set(zoom);
        unsafe { place(ns_window as *mut AnyObject) };
    }

    unsafe fn place(window: *mut AnyObject) {
        let style: usize = msg_send![window, styleMask];
        if style & FULL_SCREEN != 0 {
            return;
        }
        let buttons: [*mut AnyObject; 3] =
            [0usize, 1, 2].map(|kind| msg_send![window, standardWindowButton: kind]);
        if buttons.iter().any(|b| b.is_null()) {
            return;
        }
        let titlebar: *mut AnyObject = msg_send![buttons[0], superview];
        let container: *mut AnyObject = msg_send![titlebar, superview];
        if container.is_null() {
            return;
        }
        let zoom = ZOOM.get();
        let close: Rect = msg_send![buttons[0], frame];
        let next: Rect = msg_send![buttons[1], frame];
        let spacing = next.origin.x - close.origin.x;
        let frame: Rect = msg_send![window, frame];
        let mut bar: Rect = msg_send![container, frame];
        bar.size.height = (BAR * zoom).round();
        bar.origin.y = frame.size.height - bar.size.height;
        let _: () = msg_send![container, setFrame: bar];
        let _: () = msg_send![titlebar, setFrame: Rect { origin: Point { x: 0.0, y: 0.0 }, size: bar.size }];
        let y = ((bar.size.height - close.size.height) / 2.0).round();
        for (i, button) in buttons.into_iter().enumerate() {
            let origin = Point {
                x: (LEFT * zoom).round() + i as f64 * spacing,
                y,
            };
            let _: () = msg_send![button, setFrameOrigin: origin];
        }
    }
}

// System menus popped up by the page. A popup is a modal loop on the main thread, so these all run there.
mod menus {
    use std::cell::Cell;
    use std::sync::atomic::{AtomicU64, Ordering};

    static PAGE: AtomicU64 = AtomicU64::new(0);
    thread_local! {
        static OPEN: Cell<bool> = const { Cell::new(false) };
    }

    pub fn page() -> u64 {
        PAGE.load(Ordering::SeqCst)
    }

    // One at a time, never for a page that has since reloaded, never while a mouse button is down.
    pub fn show(page: u64, popup: impl FnOnce()) -> bool {
        if OPEN.get() || page != self::page() || button_down() {
            return false;
        }
        OPEN.set(true);
        popup();
        OPEN.set(false);
        true
    }

    pub fn close_all(new_page: bool) {
        if new_page {
            PAGE.fetch_add(1, Ordering::SeqCst);
        }
        #[cfg(target_os = "macos")]
        mac::cancel();
    }

    #[cfg(target_os = "macos")]
    fn button_down() -> bool {
        mac::button_down()
    }

    #[cfg(not(target_os = "macos"))]
    fn button_down() -> bool {
        false
    }

    #[cfg(target_os = "macos")]
    pub mod mac {
        use block2::RcBlock;
        use objc2::rc::Retained;
        use objc2::runtime::AnyObject;
        use objc2::{class, msg_send};
        use std::cell::RefCell;
        use std::ptr::NonNull;

        #[link(name = "AppKit", kind = "framework")]
        extern "C" {
            static NSMenuDidBeginTrackingNotification: *const AnyObject;
            static NSMenuDidEndTrackingNotification: *const AnyObject;
        }

        // Neither Tauri nor muda hands out a popup's NSMenu, so the open ones are noted as they track.
        thread_local! {
            static TRACKING: RefCell<Vec<Retained<AnyObject>>> = const { RefCell::new(Vec::new()) };
        }

        fn observe(name: *const AnyObject, f: impl Fn(*mut AnyObject) + 'static) {
            let block = RcBlock::new(move |note: NonNull<AnyObject>| {
                let menu: *mut AnyObject = unsafe { msg_send![note.as_ptr(), object] };
                f(menu);
            });
            unsafe {
                let center: *mut AnyObject = msg_send![class!(NSNotificationCenter), defaultCenter];
                let _: *mut AnyObject = msg_send![
                    center,
                    addObserverForName: name,
                    object: std::ptr::null::<AnyObject>(),
                    queue: std::ptr::null::<AnyObject>(),
                    usingBlock: &*block
                ];
            }
        }

        pub fn watch() {
            observe(unsafe { NSMenuDidBeginTrackingNotification }, |menu| {
                if let Some(menu) = unsafe { Retained::retain(menu) } {
                    TRACKING.with_borrow_mut(|open| open.push(menu));
                }
            });
            observe(unsafe { NSMenuDidEndTrackingNotification }, |menu| {
                TRACKING.with_borrow_mut(|open| {
                    open.retain(|m| Retained::as_ptr(m) != menu.cast_const())
                });
            });
        }

        pub fn cancel() {
            // Taken out first: cancelling can post the end notification, which edits the list.
            let open = TRACKING.with_borrow_mut(std::mem::take);
            for menu in open {
                let _: () = unsafe { msg_send![&*menu, cancelTrackingWithoutAnimation] };
            }
        }

        pub fn button_down() -> bool {
            let buttons: usize = unsafe { msg_send![class!(NSEvent), pressedMouseButtons] };
            buttons != 0
        }
    }
}

// Tauri's own popup command keeps the page's resource table locked while the menu is open, so a
// menu call made meanwhile (the menubar refreshing on focus) blocked the main thread inside the
// menu on that lock, and the app hung. This takes the menu out of the table first.
#[tauri::command]
async fn popup_menu(
    webview: tauri::Webview,
    rid: tauri::ResourceId,
    x: f64,
    y: f64,
) -> Result<bool, String> {
    use tauri::menu::ContextMenu;
    let menu = {
        let table = webview.resources_table();
        table
            .get::<tauri::menu::Menu<tauri::Wry>>(rid)
            .map_err(|e| e.to_string())?
    };
    let window = webview.window();
    let page = menus::page();
    let (tx, rx) = std::sync::mpsc::channel();
    webview
        .run_on_main_thread(move || {
            let shown = menus::show(page, || {
                let _ = menu.popup_at(window, tauri::LogicalPosition::new(x, y));
            });
            let _ = tx.send(shown);
        })
        .map_err(|e| e.to_string())?;
    rx.recv().map_err(|e| e.to_string())
}

#[tauri::command]
fn close_menus(app: tauri::AppHandle) {
    let _ = app.run_on_main_thread(|| menus::close_all(false));
}

// The Edit menu swaps to the system's text commands a moment after a field gains focus; a key
// pressed before then lands on a block command, which sends the field the text command here.
#[tauri::command]
fn text_command(app: tauri::AppHandle, action: String) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        use objc2::runtime::{AnyObject, Sel};
        use objc2::{class, msg_send, sel};
        let selector: Sel = match action.as_str() {
            "cut" => sel!(cut:),
            "copy" => sel!(copy:),
            "paste" => sel!(paste:),
            "undo" => sel!(undo:),
            "redo" => sel!(redo:),
            "selectAll" => sel!(selectAll:),
            _ => return Err(format!("No text command {action}")),
        };
        app.run_on_main_thread(move || unsafe {
            let ns_app: *mut AnyObject = msg_send![class!(NSApplication), sharedApplication];
            let nil: *mut AnyObject = std::ptr::null_mut();
            let _: bool = msg_send![ns_app, sendAction: selector, to: nil, from: nil];
        })
        .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, action);
        Ok(())
    }
}

// WebKit has no EyeDropper, so the page's color pickers sample natively: macOS's own sampler, else the eyedrop overlay.
#[tauri::command]
async fn sample_screen_color(app: tauri::AppHandle) -> Result<Option<String>, String> {
    #[cfg(target_os = "macos")]
    {
        let (tx, rx) = std::sync::mpsc::channel();
        app.run_on_main_thread(move || sampler::show(tx))
            .map_err(|e| e.to_string())?;
        tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten())
            .await
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "macos"))]
    {
        eyedrop::pick(app).await
    }
}

// Windows and Linux: a screenshot per monitor shown in a borderless topmost window that picks a pixel.
#[cfg_attr(target_os = "macos", allow(dead_code))]
mod eyedrop {
    use std::borrow::Cow;
    use std::io::Cursor;
    use std::sync::mpsc::{channel, Sender};
    use std::sync::Mutex;
    use tauri::http::{Request, Response};
    use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

    const PAGE: &str = include_str!("eyedropper.html");
    const PREFIX: &str = "eyedrop-";

    struct Session {
        shots: Vec<Vec<u8>>,
        done: Option<Sender<Option<String>>>,
    }

    static SESSION: Mutex<Option<Session>> = Mutex::new(None);

    fn png(image: &image::RgbaImage) -> Result<Vec<u8>, String> {
        use image::codecs::png::{CompressionType, FilterType, PngEncoder};
        use image::ImageEncoder;
        let mut out = Vec::new();
        PngEncoder::new_with_quality(
            Cursor::new(&mut out),
            CompressionType::Fast,
            FilterType::NoFilter,
        )
        .write_image(
            image,
            image.width(),
            image.height(),
            image::ExtendedColorType::Rgba8,
        )
        .map_err(|e| e.to_string())?;
        Ok(out)
    }

    fn finish(hex: Option<String>) {
        if let Some(done) = SESSION.lock().unwrap().as_mut().and_then(|s| s.done.take()) {
            let _ = done.send(hex);
        }
    }

    pub fn respond(request: Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
        let query = request.uri().query().unwrap_or("");
        let param = |key: &str| {
            query
                .split('&')
                .find_map(|pair| pair.strip_prefix(key)?.strip_prefix('='))
                .map(str::to_string)
        };
        let (kind, body): (&str, Cow<'static, [u8]>) = match request.uri().path() {
            "/shot.png" => {
                let shot = param("m")
                    .and_then(|m| m.parse::<usize>().ok())
                    .and_then(|m| SESSION.lock().unwrap().as_ref()?.shots.get(m).cloned());
                ("image/png", Cow::Owned(shot.unwrap_or_default()))
            }
            "/pick" => {
                // The hex arrives percent-encoded ("#" as %23).
                finish(
                    param("hex")
                        .map(|h| h.replace("%23", "#"))
                        .filter(|h| h.len() == 7),
                );
                ("text/plain", Cow::Borrowed(b"ok"))
            }
            _ => ("text/html", Cow::Borrowed(PAGE.as_bytes())),
        };
        Response::builder()
            .header("Content-Type", kind)
            .header("Access-Control-Allow-Origin", "*")
            .body(body)
            .unwrap()
    }

    pub async fn pick(app: AppHandle) -> Result<Option<String>, String> {
        let (tx, rx) = channel();
        let monitors = tauri::async_runtime::spawn_blocking(|| -> Result<Vec<_>, String> {
            xcap::Monitor::all()
                .map_err(|e| e.to_string())?
                .into_iter()
                .map(|m| {
                    let image = m.capture_image().map_err(|e| e.to_string())?;
                    let at = (
                        m.x().map_err(|e| e.to_string())?,
                        m.y().map_err(|e| e.to_string())?,
                    );
                    Ok((png(&image)?, at, (image.width(), image.height())))
                })
                .collect()
        })
        .await
        .map_err(|e| e.to_string())??;
        if monitors.is_empty() {
            return Ok(None);
        }
        let mut shots = Vec::new();
        let mut placed = Vec::new();
        for (bytes, at, size) in monitors {
            shots.push(bytes);
            placed.push((at, size));
        }
        *SESSION.lock().unwrap() = Some(Session {
            shots,
            done: Some(tx),
        });
        let scheme = if cfg!(windows) {
            "http://eyedrop.localhost"
        } else {
            "eyedrop://localhost"
        };
        let mut labels = Vec::new();
        for (i, ((x, y), (w, h))) in placed.into_iter().enumerate() {
            let label = format!("{PREFIX}{i}");
            let url = tauri::Url::parse(&format!("{scheme}/?m={i}")).map_err(|e| e.to_string())?;
            // Monitor sizes and positions are physical pixels, which is what the window builder wants here.
            let built = WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(url))
                .decorations(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .resizable(false)
                .shadow(false)
                .focused(true)
                .visible(false)
                .build();
            match built {
                Ok(window) => {
                    let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
                    let _ = window.set_size(tauri::PhysicalSize::new(w, h));
                    let _ = window.show();
                    let _ = window.set_focus();
                    let closing = label.clone();
                    window.on_window_event(move |event| {
                        if matches!(event, tauri::WindowEvent::Destroyed) && closing.ends_with("-0")
                        {
                            finish(None);
                        }
                    });
                    labels.push(label);
                }
                Err(e) => {
                    close(&app);
                    return Err(e.to_string());
                }
            }
        }
        let hex = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten())
            .await
            .map_err(|e| e.to_string())?;
        close(&app);
        *SESSION.lock().unwrap() = None;
        Ok(hex)
    }

    fn close(app: &AppHandle) {
        for (label, window) in app.webview_windows() {
            if label.starts_with(PREFIX) {
                let _ = window.destroy();
            }
        }
    }
}

#[cfg(target_os = "macos")]
mod sampler {
    use block2::RcBlock;
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    use std::cell::RefCell;
    use std::sync::mpsc::Sender;

    pub fn show(done: Sender<Option<String>>) {
        let sampler: Option<Retained<AnyObject>> =
            unsafe { msg_send![class!(NSColorSampler), new] };
        let Some(sampler) = sampler else {
            let _ = done.send(None);
            return;
        };
        let target = Retained::as_ptr(&sampler);
        // The handler keeps the sampler alive until it answers (with nil when cancelled).
        let held = RefCell::new(Some((sampler, done)));
        let handler = RcBlock::new(move |color: *mut AnyObject| {
            let Some((_sampler, done)) = held.borrow_mut().take() else {
                return;
            };
            let _ = done.send(unsafe { hex(color) });
        });
        unsafe {
            let _: () = msg_send![target, showSamplerWithSelectionHandler: &*handler];
        }
    }

    unsafe fn hex(color: *mut AnyObject) -> Option<String> {
        if color.is_null() {
            return None;
        }
        let srgb: *mut AnyObject = msg_send![class!(NSColorSpace), sRGBColorSpace];
        let color: *mut AnyObject = msg_send![color, colorUsingColorSpace: srgb];
        if color.is_null() {
            return None;
        }
        let r: f64 = msg_send![color, redComponent];
        let g: f64 = msg_send![color, greenComponent];
        let b: f64 = msg_send![color, blueComponent];
        let byte = |v: f64| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
        Some(format!("#{:02x}{:02x}{:02x}", byte(r), byte(g), byte(b)))
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
#[tauri::command]
fn open_devtools(window: tauri::WebviewWindow) {
    window.open_devtools();
}

pub fn run() {
    let mut builder = tauri::Builder::default();
    #[cfg(desktop)]
    {
        // Must be first: a second launch (a sprocket:// link on Windows/Linux) hands its URL here and quits.
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
    }
    builder
        .register_uri_scheme_protocol("eyedrop", |_ctx, request| eyedrop::respond(request))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            account_token,
            set_account_token,
            studio_ready,
            quit_app,
            close_popout,
            open_devtools,
            popup_menu,
            close_menus,
            text_command,
            sample_screen_color,
            set_interface_zoom
        ])
        // The page builds the macOS menubar itself; elsewhere there is none.
        .enable_macos_default_menu(false)
        .setup(|app| {
            // Installed builds register the scheme from the bundle; dev runs register it here.
            #[cfg(all(debug_assertions, any(windows, target_os = "linux")))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                app.deep_link().register_all()?;
            }
            // Built here instead of from the config ("create": false) to catch where it navigates.
            let config = app.config().app.windows[0].clone();
            let (on_nav, on_new) = (app.handle().clone(), app.handle().clone());
            #[cfg_attr(not(target_os = "macos"), allow(unused_variables))]
            let main = WebviewWindowBuilder::from_config(app.handle(), &config)?
                .visible(false)
                // A reload (or the dev server restarting) closes any system menu the old page opened.
                .on_page_load(|webview, payload| {
                    if payload.event() == tauri::webview::PageLoadEvent::Started {
                        let _ = webview.run_on_main_thread(|| menus::close_all(true));
                    }
                })
                .on_navigation(move |url| {
                    let inside = is_studio(url);
                    if !inside {
                        open_outside(&on_nav, url);
                    }
                    inside
                })
                .on_new_window(move |url, features| {
                    let popout = popout_label(&url)
                        .filter(|label| on_new.get_webview_window(label).is_none())
                        .and_then(|label| {
                            WebviewWindowBuilder::new(
                                &on_new,
                                label,
                                WebviewUrl::External(url.clone()),
                            )
                            .window_features(features)
                            .title("Sprocket")
                            .min_inner_size(240.0, 160.0)
                            .build()
                            .ok()
                        });
                    match popout {
                        Some(window) => NewWindowResponse::Create { window },
                        None => {
                            open_outside(&on_new, &url);
                            NewWindowResponse::Deny
                        }
                    }
                })
                .build()?;
            #[cfg(target_os = "macos")]
            {
                allow_fullscreen(&main);
                quit_guard::install(app.handle());
                menus::mac::watch();
                if let Ok(ns_window) = main.ns_window() {
                    traffic_lights::watch(ns_window as usize);
                }
            }
            // If the page never says it's ready (it failed to load), show it anyway.
            let fallback = app.handle().clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(15));
                let shown = fallback.clone();
                let _ = fallback.run_on_main_thread(move || show_main(&shown));
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .unwrap_or_else(|error| launch_failed(&error.to_string()));
}

// The window never opened (most often a missing WebView2 or WebKitGTK), so say so and point to help for this OS.
fn launch_failed(error: &str) {
    let os = if cfg!(windows) {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else {
        "linux"
    };
    let help = format!("https://docs.sprocket.ethen.net/desktop/troubleshooting#{os}");
    let choice = rfd::MessageDialog::new()
        .set_level(rfd::MessageLevel::Error)
        .set_title("Sprocket couldn't start")
        .set_description(format!("{error}\n\nThe help page lists common causes and fixes."))
        .set_buttons(rfd::MessageButtons::OkCancelCustom(
            "Open Help".into(),
            "Quit".into(),
        ))
        .show();
    if choice == rfd::MessageDialogResult::Custom("Open Help".into()) {
        let _ = tauri_plugin_opener::open_url(&help, None::<&str>);
    }
    std::process::exit(1);
}
