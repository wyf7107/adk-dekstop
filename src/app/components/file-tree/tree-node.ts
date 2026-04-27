import { Component, Input, ChangeDetectorRef, forwardRef } from '@angular/core';
import { FileNode, Tauri } from '../../services/tauri';
import { EditorState } from '../../services/editor-state';

@Component({
  selector: 'app-tree-node',
  imports: [forwardRef(() => TreeNode)],
  templateUrl: './tree-node.html',
  styleUrl: './file-tree.css',
})
export class TreeNode {
  @Input() node!: FileNode;
  @Input() level: number = 0;
  @Input() expandedDirs!: Set<string>;

  constructor(
    private tauri: Tauri,
    private editorState: EditorState,
    private cdr: ChangeDetectorRef
  ) {}

  async handleClick(node: FileNode) {
    if (node.is_directory) {
      await this.toggleDirectory(node);
    } else {
      await this.openFile(node);
    }
  }

  async toggleDirectory(node: FileNode) {
    if (this.expandedDirs.has(node.path)) {
      this.expandedDirs.delete(node.path);
      node.children = undefined;
    } else {
      this.expandedDirs.add(node.path);
      try {
        const children = await this.tauri.readDirectory(node.path);
        node.children = children;
      } catch (err) {
        console.error('Error reading directory:', err);
      }
    }
    this.cdr.detectChanges();
  }

  async openFile(node: FileNode) {
    try {
      const content = await this.tauri.readFile(node.path);
      this.editorState.openFile({
        path: node.path,
        name: node.name,
        content,
        isDirty: false,
      });
    } catch (err) {
      console.error('Error opening file:', err);
    }
  }

  isExpanded(path: string): boolean {
    return this.expandedDirs.has(path);
  }
}
