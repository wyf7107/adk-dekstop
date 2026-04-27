import { Component, Input, OnInit, OnDestroy, ViewChild, ElementRef } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { Tauri } from '../../services/tauri';
import { EditorState } from '../../services/editor-state';

@Component({
  selector: 'app-interact',
  imports: [],
  templateUrl: './interact.html',
  styleUrl: './interact.css',
})
export class Interact implements OnInit, OnDestroy {
  @Input() workspacePath?: string;
  @ViewChild('webFrame', { static: false }) webFrame?: ElementRef<HTMLIFrameElement>;

  webUrl: SafeResourceUrl | null = null;
  loading = false;
  error: string | null = null;
  private refreshSubscription?: Subscription;

  constructor(
    private tauri: Tauri,
    private sanitizer: DomSanitizer,
    private editorState: EditorState
  ) {}

  async ngOnInit() {
    if (this.workspacePath) {
      await this.startAdkWeb();
    }

    // Subscribe to file tree refresh events (triggered when new apps are created)
    this.refreshSubscription = this.editorState.fileTreeRefresh$.subscribe(() => {
      this.refreshWebUI();
    });
  }

  async ngOnDestroy() {
    // Unsubscribe
    if (this.refreshSubscription) {
      this.refreshSubscription.unsubscribe();
    }

    // Stop the server when component is destroyed
    try {
      await this.tauri.stopAdkWeb();
    } catch (err) {
      console.error('Error stopping ADK web:', err);
    }
  }

  refreshWebUI() {
    // Reload the iframe to pick up new apps
    if (this.webFrame?.nativeElement) {
      const iframe = this.webFrame.nativeElement;
      // Force reload by resetting src
      const currentSrc = iframe.src;
      iframe.src = currentSrc;
    }
  }

  async startAdkWeb() {
    this.loading = true;
    this.error = null;

    try {
      // TODO: Allow users to configure custom adk command path in settings
      const url = await this.tauri.startAdkWeb(this.workspacePath!, 8000);

      // Wait for server to be fully ready by polling health endpoint
      await this.waitForServerReady(url);

      this.webUrl = this.sanitizer.bypassSecurityTrustResourceUrl(url);
    } catch (err: any) {
      this.error = err?.toString() || 'Failed to start ADK web server';
      console.error('Error starting ADK web:', err);
    } finally {
      this.loading = false;
    }
  }

  private async waitForServerReady(baseUrl: string, maxAttempts = 10): Promise<void> {
    for (let i = 0; i < maxAttempts; i++) {
      try {
        const isHealthy = await this.tauri.checkAdkWebHealth();
        if (isHealthy) {
          return;
        }
      } catch (err) {
        // Server not ready yet, wait and retry
      }

      await new Promise(resolve => setTimeout(resolve, 500));
    }

    throw new Error('Server failed to become ready');
  }
}
