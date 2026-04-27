mod commands;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_store::Builder::new().build())
    .manage(commands::AdkWebServer::default())
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      commands::read_directory,
      commands::read_file,
      commands::write_file,
      commands::create_directory,
      commands::start_adk_web,
      commands::stop_adk_web,
      commands::get_adk_web_url,
      commands::check_adk_web_health,
      commands::save_api_key,
      commands::get_api_key,
      commands::execute_agents_cli_command,
      commands::read_skill_files,
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
