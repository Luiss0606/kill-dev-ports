use tauri::{
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    window::Color,
    Manager,
};

mod ports;

#[tauri::command]
fn get_active_ports() -> Vec<ports::PortInfo> {
    ports::get_active_dev_ports()
}

#[tauri::command]
fn kill_port(pid: u32) -> Result<(), String> {
    ports::kill_process(pid)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            // Zero out the WebView background so the CSS border-radius corners
            // are truly transparent — not the grey WKWebView default.
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_background_color(Some(Color(0, 0, 0, 0)));

                let w = window.clone();
                window.on_window_event(move |event| {
                    if let tauri::WindowEvent::Focused(false) = event {
                        let _ = w.hide();
                    }
                });
            }

            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Kill Dev Ports")
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        position,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            if window.is_visible().unwrap_or(false) {
                                let _ = window.hide();
                                return;
                            }

                            if let Ok(size) = window.outer_size() {
                                let click_x = position.x as i32;
                                let click_y = position.y as i32;
                                let win_w = size.width as i32;

                                let (mon_left, mon_right) = app
                                    .available_monitors()
                                    .ok()
                                    .and_then(|monitors| {
                                        monitors.into_iter().find(|m| {
                                            let mp = m.position();
                                            let ms = m.size();
                                            click_x >= mp.x
                                                && click_x < mp.x + ms.width as i32
                                                && click_y >= mp.y
                                                && click_y < mp.y + ms.height as i32
                                        })
                                    })
                                    .map(|m| {
                                        let mp = m.position();
                                        let ms = m.size();
                                        (mp.x, mp.x + ms.width as i32)
                                    })
                                    .unwrap_or((i32::MIN, i32::MAX));

                                let raw_x = click_x - win_w / 2;
                                let x = raw_x.max(mon_left).min(mon_right - win_w);
                                let y = click_y + 8;

                                let _ = window
                                    .set_position(tauri::PhysicalPosition::new(x, y));
                            }

                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_active_ports, kill_port])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
