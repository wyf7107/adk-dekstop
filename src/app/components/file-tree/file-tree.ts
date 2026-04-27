import { Component, Input, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { Subscription } from 'rxjs';
import { Tauri, FileNode } from '../../services/tauri';
import { EditorState } from '../../services/editor-state';
import { TreeNode } from './tree-node';

@Component({
  selector: 'app-file-tree',
  imports: [TreeNode],
  templateUrl: './file-tree.html',
  styleUrl: './file-tree.css',
})
export class FileTree implements OnInit, OnDestroy {
  @Input() workspacePath!: string;

  fileTree: FileNode[] = [];
  loading = false;
  error: string | null = null;
  workspaceName = '';
  expandedDirs = new Set<string>();

  private refreshSubscription: Subscription;

  constructor(
    private tauri: Tauri,
    private editorState: EditorState,
    private cdr: ChangeDetectorRef
  ) {
    // Subscribe to refresh events
    this.refreshSubscription = this.editorState.fileTreeRefresh$.subscribe(() => {
      console.log('File tree refresh triggered');
      this.loadFiles();
    });
  }

  async ngOnInit() {
    this.workspaceName = this.workspacePath.split('/').pop() || 'Project';
    await this.loadFiles();
  }

  ngOnDestroy() {
    if (this.refreshSubscription) {
      this.refreshSubscription.unsubscribe();
    }
  }

  async loadFiles() {
    this.loading = true;
    this.error = null;

    try {
      this.fileTree = await this.tauri.readDirectory(this.workspacePath);
    } catch (err) {
      this.error = 'Failed to load files';
      console.error('Error loading files:', err);
    } finally {
      this.loading = false;
      this.cdr.detectChanges();
    }
  }
}
