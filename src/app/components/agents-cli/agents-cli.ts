import { Component, Input, OnInit, ChangeDetectorRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Tauri, FileNode } from '../../services/tauri';
import { GeminiService, GeminiMessage } from '../../services/gemini';
import { DiffViewer, DiffRequest } from '../diff-viewer/diff-viewer';
import { EditorState } from '../../services/editor-state';

interface ChatMessage {
  type: 'system' | 'user' | 'assistant' | 'command';
  content: string;
  timestamp: Date;
  commandArgs?: string[];
}

@Component({
  selector: 'app-agents-cli',
  imports: [FormsModule, DiffViewer],
  templateUrl: './agents-cli.html',
  styleUrl: './agents-cli.css',
})
export class AgentsCli implements OnInit {
  @Input() workspacePath: string = '';
  @Input() agentsCliPath: string = ''; // Empty = auto-detect from Python installation

  messages: ChatMessage[] = [];
  userInput: string = '';
  isLoading: boolean = false;
  apiKey: string = '';
  systemInstruction: string = '';
  conversationHistory: GeminiMessage[] = [];

  agentsCliProjects: string[] = [];
  adkAgents: string[] = [];

  currentDiffRequest: DiffRequest | null = null;

  constructor(
    private tauri: Tauri,
    private gemini: GeminiService,
    private cdr: ChangeDetectorRef,
    private editorState: EditorState
  ) {}

  async ngOnInit() {
    this.initialize().catch(err => {
      console.error('Initialization error:', err);
      this.addMessage('system', 'Failed to initialize: ' + err);
    });
  }

  async initialize() {
    console.log('Starting initialization...');

    // Get API key first
    try {
      const key = await this.tauri.getApiKey();
      console.log('API key loaded:', !!key);

      if (!key) {
        this.addMessage('system', '⚠️ No API key found. Please set your Gemini API key in the welcome screen settings.');
        return;
      }
      this.apiKey = key;
    } catch (error) {
      console.error('Error loading API key:', error);
      this.addMessage('system', 'Error loading API key: ' + error);
      return;
    }

    // Show greeting
    this.addMessage('system', '✨ AI Assistant ready! I can help you build and manage agents using ADK and agents-cli.\n\nAsk me anything - create new agents, modify existing ones, run evaluations, or deploy to production!');
    console.log('Greeting shown');
    console.log('Messages count:', this.messages.length);
    console.log('API key exists:', !!this.apiKey);
    console.log('isLoading:', this.isLoading);
    console.log('Input should be enabled:', !!this.apiKey && !this.isLoading);

    // Force UI update
    this.cdr.detectChanges();
    setTimeout(() => this.cdr.detectChanges(), 0);

    // Load agents-cli skills in background
    try {
      const pathInfo = this.agentsCliPath ? `from: ${this.agentsCliPath}` : '(auto-detecting from Python installation)';
      console.log(`Loading agents-cli skills ${pathInfo}`);
      const skills = await this.tauri.readSkillFiles(this.agentsCliPath);
      console.log('Skills loaded successfully:', skills.length, 'skills found');

      // Build system instruction from skills
      const skillsContext = skills.map(([name, content]) => {
        return `# Skill: ${name}\n\n${content}`;
      }).join('\n\n---\n\n');

      const adkCodeSkill = skills.find(([name]) => name === 'google-agents-cli-adk-code');
      const adkCodeContext = adkCodeSkill ? adkCodeSkill[1] : '';

      this.systemInstruction = `You are an AI assistant that helps developers build agents using the Google ADK (Agent Development Kit) and agents-cli.

You have access to the following skills:

${skillsContext}

## Workspace Context

Current workspace: ${this.workspacePath}

## Agent Types

There are two types of agents you can create:

1. **Simple ADK agent**:
   - Simple folder structure with Python files (created manually with create-folder/create-file)
   - Works immediately with the web UI (Interact tab)
   - Good for prototypes and learning
   - Use the skills to understand the proper file structure

2. **agents-cli Project**:
   - Complete project structure with pyproject.toml, tests, deployment configs
   - Created using \`agents-cli scaffold create\` command
   - Good for production deployments
   - Has pyproject.toml marker file

**IMPORTANT**: When a user asks to create a new agent without specifying the type, you MUST ask them:

"Would you like to create:
1. A simple ADK agent (manual files, works immediately in web UI)
2. A full agents-cli project (scaffolded, includes tests and deployment config)

Please choose 1 or 2."

Wait for their response before proceeding. The implementation is completely different for each type.

## File Operations

You can read, create, and modify files and folders in the workspace. When users ask about specific files or want to modify code, use these formats:

**To create a new folder:**
\`\`\`create-folder
hello_world
\`\`\`

**To read a file (IMPORTANT: use relative paths from workspace root):**
\`\`\`read-file
hello_world/agent.py
\`\`\`

**To create a new file:**
\`\`\`create-file:hello_world/agent.py
from adk.agent import Agent

def my_agent() -> Agent:
    return Agent(name="hello_world", instruction="You are a helpful assistant")
\`\`\`

**To suggest changes to an existing file:**
\`\`\`edit-file:hello_world/agent.py
<<<SEARCH>>>
def old_function():
    return "old"
<<<REPLACE>>>
def old_function():
    return "new"
\`\`\`

**CRITICAL FORMATTING RULES for create-folder:**
1. Use create-folder to create new directories/folders
2. The code fence MUST be: \`\`\`create-folder
3. Put the folder path on the next line (relative to workspace)
4. Close with: \`\`\`
5. Automatically creates parent folders if needed (like mkdir -p)
6. Example: \`\`\`create-folder\nmy_agent\n\`\`\`

**CRITICAL FORMATTING RULES for create-file:**
1. Use create-file for NEW files that don't exist yet
2. The code fence MUST be: \`\`\`create-file:path/to/file.py
3. Content goes directly after the fence (no markers needed)
4. Close with: \`\`\`
5. If the file already exists, you'll get an error - use edit-file instead
6. IMPORTANT: The parent folder must exist - create it first with create-folder
7. For a new agent, create the folder first, then the agent.py file

**CRITICAL FORMATTING RULES for edit-file:**
1. Use edit-file ONLY for files that already exist
2. The code fence MUST be: \`\`\`edit-file:path/to/file.py
3. First line after fence MUST be: <<<SEARCH>>>
4. Next lines are the EXACT text to find (match indentation/whitespace exactly)
5. Then a line with ONLY: <<<REPLACE>>>
6. Next lines are the replacement text
7. Close with: \`\`\`
8. NO extra text, explanations, or comments between the markers
9. The SEARCH text must match the file content EXACTLY (including all whitespace)

**Example with multi-line code:**
\`\`\`edit-file:my_agent/agent.py
<<<SEARCH>>>
def greet(name: str) -> str:
    return f"Hello, {name}!"
<<<REPLACE>>>
def greet(name: str) -> str:
    greeting = f"Hello, {name}!"
    print(greeting)
    return greeting
\`\`\`

I will execute these operations and show you the results. Always read files first before editing to know the current content. Use create-file for new files, edit-file for existing files.

## Working Modes

### Mode 1: ADK agents (folders WITHOUT pyproject.toml)
For ADK agents, you act as a coding assistant:
- Create new folders using the create-folder format
- Create new files using the create-file format
- Read files using the read-file format
- Modify existing files using the edit-file format
- Help write/modify agent.py files using ADK Python API
- Explain ADK concepts (agents, tools, orchestration, callbacks, state)
- Suggest code improvements
- DO NOT execute agents-cli commands (they won't work without pyproject.toml)
- **IMPORTANT**: Refer to the loaded skills (especially google-agents-cli-adk-code) to understand the proper ADK agent file structure and requirements

### Mode 2: agents-cli Projects (folders WITH pyproject.toml)
For agents-cli projects, you can execute commands:
- Use agents-cli for scaffolding, eval, deploy, enhance
- Provide commands in this format (DO NOT include "agents-cli" prefix):

\`\`\`agents-cli
scaffold create new-agent --prototype
\`\`\`

OR for existing projects:
\`\`\`agents-cli-in:project_name
eval run
\`\`\`

The "agents-cli-in:<folder>" format runs the command inside that specific project folder.

## Guidelines

- Always detect which mode to use based on the user's question
- For ADK agents: use the loaded skills to understand proper structure, then create files accordingly
- For agents-cli projects: execute appropriate commands using the skills as reference
- Be helpful, concise, and follow best practices from the skills
- Always clarify requirements before scaffolding new projects
- **Trust the skills** - they contain the authoritative ADK documentation and best practices`;

      console.log('Assistant initialization complete');
    } catch (error: any) {
      console.error('Error loading skills:', error);
      this.addMessage('system', `⚠️ Failed to load ADK skills: ${error?.toString() || 'Unknown error'}\n\nThe AI assistant will have limited capabilities. To fix this:\n1. Install agents-cli: uv tool install google-agents-cli\n2. Verify Python is in PATH: python --version\n3. Restart the app`);
    }
  }

  async scanForProjects(): Promise<void> {
    try {
      console.log('Scanning workspace:', this.workspacePath);
      const files = await this.tauri.readDirectory(this.workspacePath);
      console.log('Found files/folders:', files.length);

      this.agentsCliProjects = [];
      this.adkAgents = [];

      for (const file of files) {
        if (file.is_directory && !file.name.startsWith('.') && !file.name.startsWith('__')) {
          try {
            const subFiles = await this.tauri.readDirectory(file.path);
            const hasPyproject = subFiles.some(f => f.name === 'pyproject.toml');
            const hasAgentPy = subFiles.some(f => f.name === 'agent.py');

            if (hasPyproject) {
              console.log(`${file.name}: agents-cli project`);
              this.agentsCliProjects.push(file.name);
            } else if (hasAgentPy) {
              console.log(`${file.name}: ADK agent`);
              this.adkAgents.push(file.name);
            }
          } catch (e) {
            console.log(`Skipping ${file.name}:`, e);
          }
        }
      }

      console.log('agents-cli projects:', this.agentsCliProjects);
      console.log('ADK agents:', this.adkAgents);
    } catch (error) {
      console.error('Error scanning for projects:', error);
    }
  }

  async sendMessage() {
    if (!this.userInput.trim() || this.isLoading) return;

    const input = this.userInput.trim();
    this.addMessage('user', input);
    this.userInput = '';

    // Add user message to conversation history
    this.conversationHistory.push({
      role: 'user',
      parts: [{ text: input }],
    });

    this.isLoading = true;
    try {
      // Get AI response
      const response = await this.gemini.sendMessage(
        this.apiKey,
        this.conversationHistory,
        this.systemInstruction
      );

      // Add assistant response to conversation history
      this.conversationHistory.push({
        role: 'model',
        parts: [{ text: response }],
      });

      // Check for read-file command
      const readFileMatch = response.match(/```read-file\n(.*?)\n```/s);
      if (readFileMatch) {
        const filePath = readFileMatch[1].trim();
        this.addMessage('assistant', response);
        await this.handleReadFile(filePath);
        this.isLoading = false;
        this.cdr.detectChanges();
        return;
      }

      // Check for create-folder command
      const createFolderMatch = response.match(/```create-folder\n(.*?)\n```/s);
      if (createFolderMatch) {
        const folderPath = createFolderMatch[1].trim();
        this.addMessage('assistant', response);
        await this.handleCreateFolder(folderPath);
        this.isLoading = false;
        this.cdr.detectChanges();
        return;
      }

      // Check for create-file command
      const createFileMatch = response.match(/```create-file:(.*?)\n([\s\S]*?)```/s);
      if (createFileMatch) {
        const filePath = createFileMatch[1].trim();
        const fileContent = createFileMatch[2];
        this.addMessage('assistant', response);
        await this.handleCreateFile(filePath, fileContent);
        this.isLoading = false;
        this.cdr.detectChanges();
        return;
      }

      // Check for edit-file command
      const editFileMatch = response.match(/```edit-file:(.*?)\n([\s\S]*?)```/s);
      if (editFileMatch) {
        const filePath = editFileMatch[1].trim();
        const editContent = editFileMatch[2];
        this.addMessage('assistant', response);
        await this.handleEditFile(filePath, editContent);
        this.isLoading = false;
        this.cdr.detectChanges();
        return;
      }

      // Check if response contains agents-cli command
      const commandMatch = response.match(/```agents-cli(?:-in:([^\n]+))?\n(.*?)\n```/s);

      if (commandMatch) {
        const targetFolder = commandMatch[1]?.trim(); // Optional folder name
        let commandLine = commandMatch[2].trim();

        // Strip 'agents-cli' prefix if present
        if (commandLine.startsWith('agents-cli ')) {
          commandLine = commandLine.substring('agents-cli '.length);
        }

        const commandArgs = commandLine.split(/\s+/).filter(arg => arg.length > 0);

        // Determine execution path
        const executionPath = targetFolder
          ? `${this.workspacePath}/${targetFolder}`
          : this.workspacePath;

        // Show AI response
        this.addMessage('assistant', response);

        // Execute the command
        const contextMsg = targetFolder ? ` in ${targetFolder}` : '';
        this.addMessage('command', `Executing: agents-cli ${commandArgs.join(' ')}${contextMsg}`, commandArgs);

        try {
          const output = await this.tauri.executeAgentsCliCommand(
            executionPath,
            commandArgs
          );

          this.addMessage('system', `Command output:\n${output}`);

          // Refresh file tree if scaffold command (creates new files/folders)
          if (commandArgs[0] === 'scaffold') {
            console.log('Refreshing file tree after scaffold command...');
            this.editorState.refreshFileTree();
          }

          // Add command result to conversation
          this.conversationHistory.push({
            role: 'user',
            parts: [{ text: `The command executed successfully. Output:\n${output}` }],
          });

        } catch (cmdError: any) {
          const errorMsg = cmdError?.toString() || 'Unknown error';
          this.addMessage('system', `Command failed:\n${errorMsg}`);

          // Add error to conversation
          this.conversationHistory.push({
            role: 'user',
            parts: [{ text: `The command failed with error:\n${errorMsg}` }],
          });
        }

      } else {
        // Just a conversation response, no command to execute
        this.addMessage('assistant', response);
      }

    } catch (error: any) {
      console.error('Agents CLI error:', error);
      const errorMsg = error?.message || error?.toString() || 'Unknown error';
      this.addMessage('system', `Error: ${errorMsg}`);
    } finally {
      this.isLoading = false;
      this.cdr.detectChanges();
    }
  }

  private addMessage(
    type: 'system' | 'user' | 'assistant' | 'command',
    content: string,
    commandArgs?: string[]
  ) {
    this.messages.push({
      type,
      content,
      timestamp: new Date(),
      commandArgs,
    });

    // Scroll to bottom after adding message
    setTimeout(() => {
      const container = document.querySelector('.messages-container');
      if (container) {
        container.scrollTop = container.scrollHeight;
      }
    }, 100);
  }

  async handleReadFile(filePath: string) {
    this.addMessage('command', `Reading file: ${filePath}`);

    try {
      const fullPath = `${this.workspacePath}/${filePath}`;
      const content = await this.tauri.readFile(fullPath);

      this.addMessage('system', `File content:\n\`\`\`\n${content}\n\`\`\``);

      // Add to conversation history
      this.conversationHistory.push({
        role: 'user',
        parts: [{ text: `Here is the content of ${filePath}:\n\n${content}` }],
      });

    } catch (error: any) {
      const errorMsg = error?.toString() || 'Unknown error';
      this.addMessage('system', `Failed to read file: ${errorMsg}`);

      this.conversationHistory.push({
        role: 'user',
        parts: [{ text: `Failed to read file ${filePath}: ${errorMsg}` }],
      });
    }
  }

  async handleCreateFolder(folderPath: string) {
    this.addMessage('command', `Creating folder: ${folderPath}`);

    try {
      const fullPath = `${this.workspacePath}/${folderPath}`;
      await this.tauri.createDirectory(fullPath);

      this.addMessage('system', `✓ Folder created: ${folderPath}`);

      // Refresh file tree to show new folder
      this.editorState.refreshFileTree();

      // Add to conversation
      this.conversationHistory.push({
        role: 'user',
        parts: [{ text: `I created the folder ${folderPath}.` }],
      });

    } catch (error: any) {
      const errorMsg = error?.toString() || 'Unknown error';
      this.addMessage('system', `Failed to create folder: ${errorMsg}`);

      this.conversationHistory.push({
        role: 'user',
        parts: [{ text: `Failed to create folder ${folderPath}: ${errorMsg}` }],
      });
    }
  }

  async handleCreateFile(filePath: string, fileContent: string) {
    this.addMessage('command', `Creating new file: ${filePath}`);

    try {
      const fullPath = `${this.workspacePath}/${filePath}`;

      // Check if file already exists
      try {
        await this.tauri.readFile(fullPath);
        this.addMessage('system', `Warning: File ${filePath} already exists. Use edit-file to modify it instead.`);
        this.conversationHistory.push({
          role: 'user',
          parts: [{ text: `File ${filePath} already exists. I cannot overwrite it.` }],
        });
        return;
      } catch {
        // File doesn't exist, which is what we want
      }

      // Show diff viewer with empty original content
      this.currentDiffRequest = {
        filePath,
        originalContent: '',
        modifiedContent: fileContent.trim(),
        description: 'AI suggested new file - Review and accept or reject',
      };

      this.cdr.detectChanges();

    } catch (error: any) {
      const errorMsg = error?.toString() || 'Unknown error';
      this.addMessage('system', `Failed to prepare new file: ${errorMsg}`);
    }
  }

  async handleEditFile(filePath: string, editContent: string) {
    this.addMessage('command', `Suggesting edit for: ${filePath}`);

    // Parse SEARCH/REPLACE format
    const searchMatch = editContent.match(/<<<SEARCH>>>\n([\s\S]*?)<<<REPLACE>>>/);

    if (!searchMatch) {
      this.addMessage('system', 'Invalid edit format. Expected <<<SEARCH>>> and <<<REPLACE>>> markers.');
      return;
    }

    const searchText = searchMatch[1].replace(/\n$/, ''); // Remove trailing newline before <<<REPLACE>>>
    const replaceText = editContent.split('<<<REPLACE>>>')[1]?.replace(/^\n/, '').trimEnd() || ''; // Remove leading newline after <<<REPLACE>>>, trim trailing whitespace

    try {
      // Read current file content
      const fullPath = `${this.workspacePath}/${filePath}`;
      const originalContent = await this.tauri.readFile(fullPath);

      // Apply the search/replace to get modified content
      const modifiedContent = originalContent.replace(searchText, replaceText);

      if (modifiedContent === originalContent) {
        this.addMessage('system', `Warning: Search text not found in ${filePath}. The file might have changed.`);
        return;
      }

      // Show diff viewer
      this.currentDiffRequest = {
        filePath,
        originalContent,
        modifiedContent,
        description: 'AI suggested changes - Review and accept or reject',
      };

      this.cdr.detectChanges();

    } catch (error: any) {
      const errorMsg = error?.toString() || 'Unknown error';
      this.addMessage('system', `Failed to prepare diff: ${errorMsg}`);
    }
  }

  async acceptDiff() {
    if (!this.currentDiffRequest) return;

    try {
      const fullPath = `${this.workspacePath}/${this.currentDiffRequest.filePath}`;
      const isNewFile = this.currentDiffRequest.originalContent === '';

      await this.tauri.writeFile(fullPath, this.currentDiffRequest.modifiedContent);

      if (isNewFile) {
        this.addMessage('system', `✓ File created: ${this.currentDiffRequest.filePath}`);
      } else {
        this.addMessage('system', `✓ Changes applied to ${this.currentDiffRequest.filePath}`);
      }

      // Refresh file tree in case timestamp changed or new file added
      this.editorState.refreshFileTree();

      // Add to conversation
      const action = isNewFile ? 'created' : 'accepted the changes to';
      this.conversationHistory.push({
        role: 'user',
        parts: [{ text: `I ${action} ${this.currentDiffRequest.filePath}.` }],
      });

      this.currentDiffRequest = null;
      this.cdr.detectChanges();

    } catch (error: any) {
      const errorMsg = error?.toString() || 'Unknown error';
      this.addMessage('system', `Failed to apply changes: ${errorMsg}`);
    }
  }

  rejectDiff() {
    if (!this.currentDiffRequest) return;

    const isNewFile = this.currentDiffRequest.originalContent === '';
    const action = isNewFile ? 'File creation rejected' : 'Changes rejected';

    this.addMessage('system', `✗ ${action} for ${this.currentDiffRequest.filePath}`);

    // Add to conversation
    const rejected = isNewFile ? 'rejected the file creation' : 'rejected the changes to';
    this.conversationHistory.push({
      role: 'user',
      parts: [{ text: `I ${rejected} ${this.currentDiffRequest.filePath}.` }],
    });

    this.currentDiffRequest = null;
    this.cdr.detectChanges();
  }

  handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendMessage();
    }
  }

  formatMessage(content: string): string {
    // Basic markdown-like formatting
    let formatted = content
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>');

    // Format code blocks
    formatted = formatted.replace(
      /```agents-cli<br>(.*?)<br>```/gs,
      '<div class="code-block command-block"><div class="code-header">agents-cli command</div><code>$1</code></div>'
    );

    formatted = formatted.replace(
      /```([a-z]*)<br>(.*?)<br>```/gs,
      '<div class="code-block"><code>$2</code></div>'
    );

    return formatted;
  }
}
