import { Component, Input, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { Subscription } from 'rxjs';
import loader from '@monaco-editor/loader';
import { EditorState, OpenFile } from '../../services/editor-state';
import { Tauri } from '../../services/tauri';
import { FileTree } from '../file-tree/file-tree';
import { AgentsCli } from '../agents-cli/agents-cli';

@Component({
  selector: 'app-editor',
  imports: [FileTree, AgentsCli],
  templateUrl: './editor.html',
  styleUrl: './editor.css',
})
export class Editor implements OnInit, OnDestroy {
  @Input() workspacePath!: string;
  openFiles: OpenFile[] = [];
  activeFile: OpenFile | null = null;
  editorContent = '';
  showAgentsCli = false;

  private editor: any;
  private monaco: any;
  private subscriptions = new Subscription();
  private editorInitialized = false;
  private pendingFile: OpenFile | null = null;
  private isUpdatingFromSubscription = false;

  constructor(
    private editorState: EditorState,
    private tauri: Tauri,
    private cdr: ChangeDetectorRef
  ) {
    // Configure Monaco loader
    loader.config({ paths: { vs: '/assets/vs' } });
  }

  ngOnInit() {
    // Set workspace in state
    if (this.workspacePath) {
      this.editorState.setWorkspace(this.workspacePath);
    }

    // Subscribe to open files
    this.subscriptions.add(
      this.editorState.openFiles.subscribe((files) => {
        this.openFiles = files;
        setTimeout(() => this.cdr.detectChanges(), 0);
      })
    );

    // Subscribe to active file
    this.subscriptions.add(
      this.editorState.activeFile.subscribe((file) => {
        this.activeFile = file;
        if (file) {
          this.editorContent = file.content;

          // Check if editor exists and is still attached to DOM
          const container = document.querySelector('.monaco-container');
          const needsInit = !this.editorInitialized || !container || !this.editor;

          if (needsInit) {
            // Dispose old editor if it exists
            if (this.editor) {
              this.editor.dispose();
              this.editorInitialized = false;
            }

            this.pendingFile = file;
            // Use setTimeout to defer initialization until after current change detection
            setTimeout(() => this.initializeMonaco(), 0);
          } else if (this.editor) {
            // Update editor content if it changed (e.g., switching tabs)
            const currentContent = this.editor.getValue();
            if (currentContent !== file.content) {
              this.isUpdatingFromSubscription = true;
              this.editor.setValue(file.content);
              this.updateEditorLanguage(file.name);
              this.isUpdatingFromSubscription = false;
            }

            // Trigger change detection to update active tab highlighting
            setTimeout(() => this.cdr.detectChanges(), 0);
          }
        }
      })
    );
  }

  async initializeMonaco(): Promise<void> {
    if (this.editorInitialized) return;

    // Wait for DOM element to be available
    const checkContainer = async () => {
      const container = document.querySelector('.monaco-container') as HTMLElement;
      if (!container) {
        // Container not ready yet, check again
        requestAnimationFrame(checkContainer);
        return;
      }

      try {
        this.monaco = await loader.init();

        this.editor = this.monaco.editor.create(container, {
          value: this.pendingFile?.content || '',
          language: 'python',
          theme: 'vs-dark',
          automaticLayout: true,
          fontSize: 14,
          minimap: { enabled: true },
          scrollBeyondLastLine: false,
          wordWrap: 'on',
        });

        // Listen for content changes
        this.editor.onDidChangeModelContent(() => {
          // Don't update state if we're setting the value from subscription
          if (this.isUpdatingFromSubscription) return;

          if (this.activeFile) {
            const content = this.editor.getValue();
            this.editorState.updateFileContent(
              this.activeFile.path,
              content,
              content !== this.activeFile.content
            );
          }
        });

        // Add save command (Ctrl+S / Cmd+S)
        this.editor.addCommand(
          this.monaco.KeyMod.CtrlCmd | this.monaco.KeyCode.KeyS,
          () => {
            this.saveFile();
          }
        );

        this.editorInitialized = true;

        // Set language based on file extension
        if (this.pendingFile) {
          this.updateEditorLanguage(this.pendingFile.name);
          this.pendingFile = null;
        }
      } catch (error) {
        console.error('Failed to initialize Monaco editor:', error);
      }
    };

    requestAnimationFrame(checkContainer);
  }

  ngOnDestroy() {
    if (this.editor) {
      this.editor.dispose();
    }
    this.subscriptions.unsubscribe();
  }

  setActiveFile(path: string) {
    this.editorState.setActiveFile(path);
  }

  closeFile(event: Event, path: string) {
    event.stopPropagation();
    this.editorState.closeFile(path);
  }

  async saveFile() {
    if (this.activeFile && this.activeFile.isDirty) {
      try {
        await this.tauri.writeFile(this.activeFile.path, this.editorContent);
        this.editorState.updateFileContent(
          this.activeFile.path,
          this.editorContent,
          false
        );
      } catch (err) {
        console.error('Error saving file:', err);
      }
    }
  }

  private updateEditorLanguage(fileName: string) {
    if (!this.editor || !this.monaco) return;

    const extension = fileName.split('.').pop()?.toLowerCase();
    const languageMap: { [key: string]: string } = {
      py: 'python',
      js: 'javascript',
      ts: 'typescript',
      html: 'html',
      css: 'css',
      json: 'json',
      yaml: 'yaml',
      yml: 'yaml',
      md: 'markdown',
      txt: 'plaintext',
    };

    const language = extension ? languageMap[extension] || 'plaintext' : 'plaintext';
    const model = this.editor.getModel();
    if (model) {
      this.monaco.editor.setModelLanguage(model, language);
    }
  }

  toggleAgentsCli() {
    this.showAgentsCli = !this.showAgentsCli;
  }
}
