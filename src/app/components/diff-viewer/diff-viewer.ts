import { Component, Input, Output, EventEmitter, OnInit, OnDestroy, ViewChild, ElementRef, AfterViewInit } from '@angular/core';
import loader from '@monaco-editor/loader';

export interface DiffRequest {
  filePath: string;
  originalContent: string;
  modifiedContent: string;
  description?: string;
}

@Component({
  selector: 'app-diff-viewer',
  templateUrl: './diff-viewer.html',
  styleUrl: './diff-viewer.css',
  standalone: true,
})
export class DiffViewer implements OnInit, AfterViewInit, OnDestroy {
  @Input() diffRequest: DiffRequest | null = null;
  @Output() onAccept = new EventEmitter<void>();
  @Output() onReject = new EventEmitter<void>();

  @ViewChild('diffContainer', { static: false }) diffContainer!: ElementRef;

  private diffEditor: any;
  private monaco: any;

  ngOnInit() {}

  async ngAfterViewInit() {
    if (this.diffRequest) {
      await this.initializeDiffEditor();
    }
  }

  ngOnDestroy() {
    if (this.diffEditor) {
      this.diffEditor.dispose();
    }
  }

  async initializeDiffEditor() {
    if (!this.diffRequest) return;

    try {
      this.monaco = await loader.init();

      const originalModel = this.monaco.editor.createModel(
        this.diffRequest.originalContent,
        this.getLanguageFromPath(this.diffRequest.filePath)
      );

      const modifiedModel = this.monaco.editor.createModel(
        this.diffRequest.modifiedContent,
        this.getLanguageFromPath(this.diffRequest.filePath)
      );

      this.diffEditor = this.monaco.editor.createDiffEditor(this.diffContainer.nativeElement, {
        automaticLayout: true,
        readOnly: true,
        renderSideBySide: true,
        theme: 'vs-dark',
        minimap: { enabled: false },
      });

      this.diffEditor.setModel({
        original: originalModel,
        modified: modifiedModel,
      });

    } catch (error) {
      console.error('Failed to initialize diff editor:', error);
    }
  }

  getLanguageFromPath(filePath: string): string {
    const extension = filePath.split('.').pop()?.toLowerCase();
    const languageMap: { [key: string]: string } = {
      js: 'javascript',
      ts: 'typescript',
      py: 'python',
      html: 'html',
      css: 'css',
      json: 'json',
      yaml: 'yaml',
      yml: 'yaml',
      md: 'markdown',
      txt: 'plaintext',
    };
    return extension ? languageMap[extension] || 'plaintext' : 'plaintext';
  }

  accept() {
    this.onAccept.emit();
  }

  reject() {
    this.onReject.emit();
  }
}
