use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use std::process::{Child, Command};
use std::sync::Mutex;
use tauri::{Manager, State};

#[derive(Debug, Serialize, Deserialize)]
pub struct FileNode {
    pub name: String,
    pub path: String,
    pub is_directory: bool,
    pub children: Option<Vec<FileNode>>,
}

#[tauri::command]
pub fn read_directory(path: String) -> Result<Vec<FileNode>, String> {
    let dir_path = Path::new(&path);

    if !dir_path.exists() {
        return Err(format!("Path does not exist: {}", path));
    }

    if !dir_path.is_dir() {
        return Err(format!("Path is not a directory: {}", path));
    }

    let mut nodes = Vec::new();

    match fs::read_dir(dir_path) {
        Ok(entries) => {
            for entry in entries {
                match entry {
                    Ok(entry) => {
                        let entry_path = entry.path();
                        let is_dir = entry_path.is_dir();
                        let name = entry.file_name().to_string_lossy().to_string();
                        let path_str = entry_path.to_string_lossy().to_string();

                        nodes.push(FileNode {
                            name,
                            path: path_str,
                            is_directory: is_dir,
                            children: None,
                        });
                    }
                    Err(e) => {
                        eprintln!("Error reading entry: {}", e);
                    }
                }
            }

            // Sort: directories first, then by name
            nodes.sort_by(|a, b| {
                match (a.is_directory, b.is_directory) {
                    (true, false) => std::cmp::Ordering::Less,
                    (false, true) => std::cmp::Ordering::Greater,
                    _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
                }
            });

            Ok(nodes)
        }
        Err(e) => Err(format!("Failed to read directory: {}", e)),
    }
}

#[tauri::command]
pub fn read_file(path: String) -> Result<String, String> {
    match fs::read_to_string(&path) {
        Ok(content) => Ok(content),
        Err(e) => Err(format!("Failed to read file: {}", e)),
    }
}

#[tauri::command]
pub fn write_file(path: String, content: String) -> Result<(), String> {
    match fs::write(&path, content) {
        Ok(_) => Ok(()),
        Err(e) => Err(format!("Failed to write file: {}", e)),
    }
}

#[tauri::command]
pub fn create_directory(path: String) -> Result<(), String> {
    match fs::create_dir_all(&path) {
        Ok(_) => Ok(()),
        Err(e) => Err(format!("Failed to create directory: {}", e)),
    }
}

// State to hold the ADK web server process
pub struct AdkWebServer {
    pub process: Mutex<Option<Child>>,
    pub port: Mutex<u16>,
}

impl Default for AdkWebServer {
    fn default() -> Self {
        Self {
            process: Mutex::new(None),
            port: Mutex::new(8000),
        }
    }
}

#[tauri::command]
pub async fn start_adk_web(
    workspace_path: String,
    port: u16,
    adk_command_path: Option<String>,
    server_state: State<'_, AdkWebServer>,
    app: tauri::AppHandle,
) -> Result<String, String> {
    // Check if already running
    let mut process_guard = server_state.process.lock().unwrap();
    if process_guard.is_some() {
        return Ok(format!("http://localhost:{}/dev-ui/", port));
    }

    // Use custom path or default to 'adk'
    let adk_cmd = adk_command_path.unwrap_or_else(|| "adk".to_string());

    // Get API key from store
    let store = app.store("settings.json")
        .map_err(|e| format!("Failed to access store: {}", e))?;

    let api_key = match store.get("gemini_api_key") {
        Some(value) => value.as_str().map(|s| s.to_string()),
        None => None
    };

    // Start the adk web server with auto-reload enabled for agent changes
    let mut cmd = Command::new(&adk_cmd);
    cmd.arg("web")
        .arg(&workspace_path)
        .arg("--reload_agents");

    // Pass API key as environment variable if available
    if let Some(key) = api_key {
        cmd.env("GOOGLE_API_KEY", key);
    }

    // Hide terminal window on Windows only
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);

        // Suppress output on Windows only
        cmd.stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null());
    }

    let child = cmd.spawn()
        .map_err(|e| format!("Failed to start adk web using '{}': {}.\n\nTroubleshooting:\n• Make sure adk-python is installed globally: pip install google-adk\n• Or specify the full path to the adk command in settings\n• If using a venv, install adk-python globally instead", adk_cmd, e))?;

    *process_guard = Some(child);
    *server_state.port.lock().unwrap() = port;

    // Wait a bit for server to start
    std::thread::sleep(std::time::Duration::from_secs(2));

    Ok(format!("http://localhost:{}/dev-ui/", port))
}

#[tauri::command]
pub async fn stop_adk_web(server_state: State<'_, AdkWebServer>) -> Result<(), String> {
    let mut process_guard = server_state.process.lock().unwrap();

    if let Some(mut child) = process_guard.take() {
        child.kill().map_err(|e| format!("Failed to stop adk web: {}", e))?;
        *server_state.port.lock().unwrap() = 8000;
    }

    Ok(())
}

#[tauri::command]
pub fn get_adk_web_url(server_state: State<'_, AdkWebServer>) -> Result<String, String> {
    let process_guard = server_state.process.lock().unwrap();

    if process_guard.is_some() {
        let port = *server_state.port.lock().unwrap();
        Ok(format!("http://localhost:{}/dev-ui/", port))
    } else {
        Err("ADK web server is not running".to_string())
    }
}

// API Key storage
use tauri_plugin_store::StoreExt;

#[tauri::command]
pub async fn save_api_key(app: tauri::AppHandle, api_key: String) -> Result<(), String> {
    let store = app.store("settings.json")
        .map_err(|e| format!("Failed to access store: {}", e))?;

    store.set("gemini_api_key", serde_json::json!(api_key));

    store.save()
        .map_err(|e| format!("Failed to save store: {}", e))?;

    Ok(())
}

#[tauri::command]
pub fn get_api_key(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let store = app.store("settings.json")
        .map_err(|e| format!("Failed to access store: {}", e))?;

    match store.get("gemini_api_key") {
        Some(value) => {
            if let Some(key) = value.as_str() {
                Ok(Some(key.to_string()))
            } else {
                Ok(None)
            }
        }
        None => Ok(None)
    }
}

#[tauri::command]
pub async fn check_adk_web_health(server_state: State<'_, AdkWebServer>) -> Result<bool, String> {
    // Get the port in a scoped block to ensure the mutex guard is dropped
    let port = {
        let process_guard = server_state.process.lock().unwrap();

        if process_guard.is_none() {
            return Err("ADK web server is not running".to_string());
        }

        *server_state.port.lock().unwrap()
    }; // process_guard is dropped here

    // Use reqwest to check the health endpoint
    let health_url = format!("http://localhost:{}/health", port);

    match reqwest::get(&health_url).await {
        Ok(response) => Ok(response.status().is_success()),
        Err(_) => Ok(false),
    }
}

#[tauri::command]
pub async fn execute_agents_cli_command(
    workspace_path: String,
    command_args: Vec<String>,
) -> Result<String, String> {
    // Execute agents-cli command
    let output = Command::new("agents-cli")
        .current_dir(&workspace_path)
        .args(&command_args)
        .output()
        .map_err(|e| format!("Failed to execute agents-cli: {}.\n\nTroubleshooting:\n• Make sure agents-cli is installed: uvx google-agents-cli setup\n• The 'agents-cli' command should be available in your PATH", e))?;

    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();

    if !output.status.success() {
        return Err(format!("Command failed:\n{}\n{}", stdout, stderr));
    }

    Ok(stdout)
}

#[tauri::command]
pub fn read_skill_files(agents_cli_path: String, app: tauri::AppHandle) -> Result<Vec<(String, String)>, String> {
    use std::fs;

    // Use bundled skills from app resources
    let skills_dir = if agents_cli_path.is_empty() {
        // Get the bundled skills directory from Tauri resources
        let resource_path = app.path().resource_dir()
            .map_err(|e| format!("Failed to get resource directory: {}", e))?;

        resource_path.join("skills")
    } else {
        // Allow custom path if provided (for development)
        Path::new(&agents_cli_path).join("skills")
    };

    if !skills_dir.exists() {
        return Err(format!("Skills directory not found: {}. This is a bundling issue - please reinstall the app.", skills_dir.display()));
    }

    let mut skills = Vec::new();

    let skill_dirs = fs::read_dir(&skills_dir)
        .map_err(|e| format!("Failed to read skills directory: {}", e))?;

    for entry in skill_dirs {
        if let Ok(entry) = entry {
            if entry.path().is_dir() {
                let skill_file = entry.path().join("SKILL.md");
                if skill_file.exists() {
                    let mut content = fs::read_to_string(&skill_file)
                        .map_err(|e| format!("Failed to read skill file: {}", e))?;

                    // Also load reference files if they exist
                    let references_dir = entry.path().join("references");
                    if references_dir.exists() && references_dir.is_dir() {
                        if let Ok(ref_entries) = fs::read_dir(&references_dir) {
                            for ref_entry in ref_entries {
                                if let Ok(ref_entry) = ref_entry {
                                    let ref_path = ref_entry.path();
                                    if ref_path.is_file() && ref_path.extension().map_or(false, |ext| ext == "md") {
                                        if let Ok(ref_content) = fs::read_to_string(&ref_path) {
                                            let ref_name = ref_path.file_name()
                                                .unwrap_or_default()
                                                .to_string_lossy();
                                            content.push_str(&format!("\n\n---\n\n# Reference: {}\n\n{}", ref_name, ref_content));
                                        }
                                    }
                                }
                            }
                        }
                    }

                    let skill_name = entry.file_name().to_string_lossy().to_string();
                    skills.push((skill_name, content));
                }
            }
        }
    }

    Ok(skills)
}
