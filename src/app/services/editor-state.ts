import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';

export interface OpenFile {
  path: string;
  name: string;
  content: string;
  isDirty: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class EditorState {
  private workspacePath$ = new BehaviorSubject<string | null>(null);
  private openFiles$ = new BehaviorSubject<OpenFile[]>([]);
  private activeFile$ = new BehaviorSubject<OpenFile | null>(null);
  private fileTreeRefreshSubject$ = new Subject<void>();

  workspacePath = this.workspacePath$.asObservable();
  openFiles = this.openFiles$.asObservable();
  activeFile = this.activeFile$.asObservable();
  fileTreeRefresh$ = this.fileTreeRefreshSubject$.asObservable();

  setWorkspace(path: string) {
    this.workspacePath$.next(path);
    this.openFiles$.next([]);
    this.activeFile$.next(null);
  }

  openFile(file: OpenFile) {
    const files = this.openFiles$.value;
    const existing = files.find((f) => f.path === file.path);

    if (!existing) {
      this.openFiles$.next([...files, file]);
    }

    this.activeFile$.next(file);
  }

  closeFile(path: string) {
    const files = this.openFiles$.value.filter((f) => f.path !== path);
    this.openFiles$.next(files);

    const active = this.activeFile$.value;
    if (active?.path === path) {
      this.activeFile$.next(files.length > 0 ? files[0] : null);
    }
  }

  updateFileContent(path: string, content: string, isDirty: boolean = true) {
    const files = this.openFiles$.value;
    const file = files.find((f) => f.path === path);

    if (file) {
      file.content = content;
      file.isDirty = isDirty;
      this.openFiles$.next([...files]);

      if (this.activeFile$.value?.path === path) {
        this.activeFile$.next({ ...file });
      }
    }
  }

  setActiveFile(path: string) {
    const file = this.openFiles$.value.find((f) => f.path === path);
    if (file) {
      this.activeFile$.next(file);
    }
  }

  refreshFileTree() {
    this.fileTreeRefreshSubject$.next();
  }
}
