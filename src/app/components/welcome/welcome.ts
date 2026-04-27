import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { Tauri } from '../../services/tauri';

@Component({
  selector: 'app-welcome',
  imports: [FormsModule],
  templateUrl: './welcome.html',
  styleUrl: './welcome.css',
})
export class Welcome implements OnInit {
  apiKey: string = '';
  error: string | null = null;

  constructor(
    private router: Router,
    private tauri: Tauri
  ) {}

  async ngOnInit() {
    // Load existing API key if available
    const existingKey = await this.tauri.getApiKey();
    if (existingKey) {
      this.apiKey = existingKey;
    }
  }

  async openAgent() {
    if (!await this.validateAndSaveApiKey()) {
      return;
    }

    const folderPath = await this.tauri.openFolderDialog();

    if (folderPath) {
      this.router.navigate(['/workspace'], { queryParams: { path: folderPath } });
    }
  }

  async createAgent() {
    if (!await this.validateAndSaveApiKey()) {
      return;
    }

    const folderPath = await this.tauri.openFolderDialog();

    if (folderPath) {
      // TODO: Show agent creation wizard then navigate
      this.router.navigate(['/workspace'], { queryParams: { path: folderPath } });
    }
  }

  private async validateAndSaveApiKey(): Promise<boolean> {
    if (!this.apiKey || this.apiKey.trim() === '') {
      this.error = 'Please enter your Gemini API key';
      return false;
    }

    try {
      await this.tauri.saveApiKey(this.apiKey);
      this.error = null;
      return true;
    } catch (err: any) {
      this.error = 'Failed to save API key: ' + (err?.toString() || 'Unknown error');
      return false;
    }
  }
}
