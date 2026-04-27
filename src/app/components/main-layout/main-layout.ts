import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Editor } from '../editor/editor';
import { Interact } from '../interact/interact';

@Component({
  selector: 'app-main-layout',
  imports: [Editor, Interact],
  templateUrl: './main-layout.html',
  styleUrl: './main-layout.css',
})
export class MainLayout implements OnInit {
  activeTab: 'build' | 'interact' | 'evaluate' | 'deploy' = 'build';
  workspacePath: string | null = null;

  constructor(
    private route: ActivatedRoute,
    private router: Router
  ) {}

  ngOnInit() {
    // Get workspace path from query params
    this.route.queryParams.subscribe((params) => {
      if (params['path']) {
        this.workspacePath = params['path'];
      }
    });
  }

  switchTab(tab: 'build' | 'interact' | 'evaluate' | 'deploy') {
    this.activeTab = tab;
  }

  goBack() {
    this.router.navigate(['/']);
  }
}
