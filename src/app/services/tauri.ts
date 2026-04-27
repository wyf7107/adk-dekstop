import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';

export interface FileNode {
  name: string;
  path: string;
  is_directory: boolean;
  children?: FileNode[];
}

@Injectable({
  providedIn: 'root',
})
export class Tauri {
  async openFolderDialog(): Promise<string | null> {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: 'Select Agent Folder',
      });

      return typeof selected === 'string' ? selected : null;
    } catch (error) {
      console.error('Error opening folder dialog:', error);
      return null;
    }
  }

  async readDirectory(path: string): Promise<FileNode[]> {
    try {
      return await invoke<FileNode[]>('read_directory', { path });
    } catch (error) {
      console.error('Error reading directory:', error);
      throw error;
    }
  }

  async readFile(path: string): Promise<string> {
    try {
      return await invoke<string>('read_file', { path });
    } catch (error) {
      console.error('Error reading file:', error);
      throw error;
    }
  }

  async writeFile(path: string, content: string): Promise<void> {
    try {
      await invoke('write_file', { path, content });
    } catch (error) {
      console.error('Error writing file:', error);
      throw error;
    }
  }

  async createDirectory(path: string): Promise<void> {
    try {
      await invoke('create_directory', { path });
    } catch (error) {
      console.error('Error creating directory:', error);
      throw error;
    }
  }

  async startAdkWeb(workspacePath: string, port: number = 8000, adkCommandPath?: string): Promise<string> {
    try {
      return await invoke<string>('start_adk_web', {
        workspacePath,
        port,
        adkCommandPath: adkCommandPath || null
      });
    } catch (error) {
      console.error('Error starting ADK web:', error);
      throw error;
    }
  }

  async stopAdkWeb(): Promise<void> {
    try {
      await invoke('stop_adk_web');
    } catch (error) {
      console.error('Error stopping ADK web:', error);
      throw error;
    }
  }

  async getAdkWebUrl(): Promise<string> {
    try {
      return await invoke<string>('get_adk_web_url');
    } catch (error) {
      console.error('Error getting ADK web URL:', error);
      throw error;
    }
  }

  async checkAdkWebHealth(): Promise<boolean> {
    try {
      return await invoke<boolean>('check_adk_web_health');
    } catch (error) {
      console.error('Error checking ADK web health:', error);
      return false;
    }
  }

  async saveApiKey(apiKey: string): Promise<void> {
    try {
      await invoke('save_api_key', { apiKey });
    } catch (error) {
      console.error('Error saving API key:', error);
      throw error;
    }
  }

  async getApiKey(): Promise<string | null> {
    try {
      return await invoke<string | null>('get_api_key');
    } catch (error) {
      console.error('Error getting API key:', error);
      return null;
    }
  }

  async executeAgentsCliCommand(workspacePath: string, commandArgs: string[]): Promise<string> {
    try {
      return await invoke<string>('execute_agents_cli_command', { workspacePath, commandArgs });
    } catch (error) {
      console.error('Error executing agents-cli command:', error);
      throw error;
    }
  }

  async readSkillFiles(agentsCliPath: string): Promise<Array<[string, string]>> {
    try {
      return await invoke<Array<[string, string]>>('read_skill_files', { agentsCliPath });
    } catch (error) {
      console.error('Error reading skill files:', error);
      throw error;
    }
  }
}
