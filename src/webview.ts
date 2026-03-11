import * as vscode from 'vscode';
import { getConfig, PluginConfig, ScaffoldConfig, FileTemplatesConfig, ConstantsConfig, restoreDefaultConfig, generateDefaultTemplates, generateDefaultScaffolds } from './config';
import { createScaffoldFiles, selectDirectory } from './scaffold';

type WebviewMessage =
| { command: 'getConfig' }
| { command: 'createScaffold'; scaffoldName: string }
| { command: 'createScaffoldAt'; scaffoldName: string }
| { command: 'openSettings' }
| { command: 'updateConfig'; config: { constants?: ConstantsConfig; fileTemplates?: FileTemplatesConfig; scaffolds?: Record<string, ScaffoldConfig> } }
| { command: 'deleteItem'; type: 'constant' | 'template' | 'scaffold'; key: string }
| { command: 'restoreDefaults' }
| { command: 'generateDefaultTemplates' }
| { command: 'generateDefaultScaffolds' };

/**
 * 侧边栏 Scaffold 列表视图
 */
export class TemplatesWebViewProvider implements vscode.WebviewViewProvider {
    public static readonly viewType = 'fileTemplatesPro.mainView';
    private _view?: vscode.WebviewView;
    private static _instance?: TemplatesWebViewProvider;
    
    public static get instance(): TemplatesWebViewProvider | undefined {
        return TemplatesWebViewProvider._instance;
    }

    constructor(private readonly _extensionUri: vscode.Uri) {
        TemplatesWebViewProvider._instance = this;
    }

    public resolveWebviewView(
        webviewView: vscode.WebviewView,
        _context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken
    ): void {
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this._extensionUri]
        };

        webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

        webviewView.webview.onDidReceiveMessage(async (message: WebviewMessage) => {
            switch (message.command) {
                case 'getConfig':
                    this._sendConfig();
                    break;
                case 'createScaffold':
                    await this._handleCreateScaffold(message.scaffoldName);
                    break;
                case 'createScaffoldAt':
                    await this._handleCreateScaffoldAt(message.scaffoldName);
                    break;
                case 'openSettings':
                    await this._handleOpenSettings();
                    break;
                case 'updateConfig':
                    await this._handleUpdateConfig(message.config);
                    break;
                case 'deleteItem':
                    await this._handleDeleteItem(message.type, message.key);
                    break;
                case 'restoreDefaults':
                    await this._handleRestoreDefaults();
                    break;
                case 'generateDefaultTemplates':
                    await this._handleGenerateDefaultTemplates();
                    break;
                case 'generateDefaultScaffolds':
                    await this._handleGenerateDefaultScaffolds();
                    break;
            }
        });
    }

    private _sendConfig(): void {
        if (!this._view) { return; }
        const config = getConfig();
        this._view.webview.postMessage({ command: 'config', data: config });
    }

    private async _handleCreateScaffold(scaffoldName: string): Promise<void> {
        const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
        if (!workspaceFolder) {
            vscode.window.showErrorMessage('Please open a workspace first.');
            return;
        }

        const config = getConfig();
        const scaffold = config.scaffolds[scaffoldName];
        if (!scaffold) {
            vscode.window.showErrorMessage(`Scaffold "${scaffoldName}" not found.`);
            return;
        }

        await createScaffoldFiles(scaffoldName, workspaceFolder.uri, scaffold, config);
    }

    private async _handleCreateScaffoldAt(scaffoldName: string): Promise<void> {
        const targetDirectory = await selectDirectory();
        if (!targetDirectory) {
            return;
        }

        const config = getConfig();
        const scaffold = config.scaffolds[scaffoldName];
        if (!scaffold) {
            vscode.window.showErrorMessage(`Scaffold "${scaffoldName}" not found.`);
            return;
        }

        await createScaffoldFiles(scaffoldName, targetDirectory, scaffold, config);
    }

    private async _handleOpenSettings(): Promise<void> {
        SettingsPanel.createOrShow(this._extensionUri);
    }

    private async _handleUpdateConfig(config: Partial<PluginConfig>): Promise<void> {
        const vscodeConfig = vscode.workspace.getConfiguration('fileTemplatesPro');

        if (config.constants !== undefined) {
            await vscodeConfig.update('constants', config.constants, vscode.ConfigurationTarget.Global);
        }
        if (config.fileTemplates !== undefined) {
            await vscodeConfig.update('fileTemplates', config.fileTemplates, vscode.ConfigurationTarget.Global);
        }
        if (config.scaffolds !== undefined) {
            await vscodeConfig.update('scaffolds', config.scaffolds, vscode.ConfigurationTarget.Global);
        }

        this._sendConfig();
    }

    private async _handleDeleteItem(type: 'constant' | 'template' | 'scaffold', key: string): Promise<void> {
        console.log(`[DEBUG] _handleDeleteItem called: type=${type}, key=${key}`);
        const confirm = await vscode.window.showWarningMessage(
            `Delete "${key}"?`,
            { modal: true },
            'Delete'
        );
        console.log(`[DEBUG] confirm result: ${confirm}`);
        if (confirm !== 'Delete') { return; }

        const vscodeConfig = vscode.workspace.getConfiguration('fileTemplatesPro');
        try {
            if (type === 'constant') {
                const existing = vscodeConfig.get<ConstantsConfig>('constants') || {};
                const constants = { ...existing };
                delete constants[key];
                await vscodeConfig.update('constants', constants, vscode.ConfigurationTarget.Global);
            } else if (type === 'template') {
                const existing = vscodeConfig.get<FileTemplatesConfig>('fileTemplates') || {};
                const templates = { ...existing };
                delete templates[key];
                await vscodeConfig.update('fileTemplates', templates, vscode.ConfigurationTarget.Global);
            } else if (type === 'scaffold') {
                const existing = vscodeConfig.get<Record<string, ScaffoldConfig>>('scaffolds') || {};
                const scaffolds = { ...existing };
                delete scaffolds[key];
                await vscodeConfig.update('scaffolds', scaffolds, vscode.ConfigurationTarget.Global);
            }
            console.log(`[DEBUG] Delete successful, sending config update`);
            this._sendConfig();
        } catch (e) {
            console.error(`[DEBUG] Delete failed:`, e);
            vscode.window.showErrorMessage('Failed to delete: ' + e);
        }
    }

    private async _handleRestoreDefaults(): Promise<void> {
        const confirm = await vscode.window.showWarningMessage(
            'Generate default templates and scaffolds?',
            { modal: true },
            'Generate'
        );
        if (confirm !== 'Generate') { return; }

        await restoreDefaultConfig();
        this._sendConfig();
        vscode.window.showInformationMessage('Default templates and scaffolds generated.');
    }

    private async _handleGenerateDefaultTemplates(): Promise<void> {
        const confirm = await vscode.window.showWarningMessage(
            'Generate default file templates?',
            { modal: true },
            'Generate'
        );
        if (confirm !== 'Generate') { return; }

        await generateDefaultTemplates();
        this._sendConfig();
        vscode.window.showInformationMessage('Default file templates generated.');
    }

    private async _handleGenerateDefaultScaffolds(): Promise<void> {
        const confirm = await vscode.window.showWarningMessage(
            'Generate default scaffolds?',
            { modal: true },
            'Generate'
        );
        if (confirm !== 'Generate') { return; }

        await generateDefaultScaffolds();
        this._sendConfig();
        vscode.window.showInformationMessage('Default scaffolds generated.');
    }

    public refresh(): void {
        if (this._view) {
            this._sendConfig();
        }
    }

    private _getHtmlForWebview(webview: vscode.Webview): string {
        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>File Templates Pro</title>
    <style>
        :root {
            /* 温暖奶油灰配色方案 - 柔和护眼 */
            --md-sys-color-primary: #1a73e8;
            --md-sys-color-on-primary: #ffffff;
            --md-sys-color-primary-container: #d4e5f9;
            --md-sys-color-on-primary-container: #1557b0;
            --md-sys-color-secondary: #5f6368;
            --md-sys-color-on-secondary: #ffffff;
            --md-sys-color-secondary-container: #e8e6e1;
            --md-sys-color-on-secondary-container: #3c4043;
            --md-sys-color-surface: #f5f3ef;
            --md-sys-color-surface-variant: #ebe8e3;
            --md-sys-color-on-surface: #2d2a26;
            --md-sys-color-on-surface-variant: #5c5852;
            --md-sys-color-outline: #c9c5be;
            --md-sys-color-outline-variant: #ddd9d2;
            --md-sys-color-error: #c5221f;
            --md-sys-shape-corner-small: 6px;
            --md-sys-shape-corner-medium: 8px;
            --md-sys-shape-corner-large: 12px;
            --md-sys-shape-corner-extra-large: 20px;
            --md-sys-elevation-1: 0 1px 2px 0 rgba(60,56,54,0.08), 0 1px 3px 1px rgba(60,56,54,0.06);
            --md-sys-elevation-2: 0 1px 2px 0 rgba(60,56,54,0.12), 0 2px 6px 2px rgba(60,56,54,0.08);
        }

        @media (prefers-color-scheme: dark) {
            :root {
                --md-sys-color-primary: #8ab4f8;
                --md-sys-color-on-primary: #174ea6;
                --md-sys-color-primary-container: #1a3a5c;
                --md-sys-color-on-primary-container: #aecbfa;
                --md-sys-color-secondary: #9aa0a6;
                --md-sys-color-on-secondary: #2d3236;
                --md-sys-color-secondary-container: #2d3236;
                --md-sys-color-on-secondary-container: #dadce0;
                --md-sys-color-surface: #1c1b19;
                --md-sys-color-surface-variant: #282622;
                --md-sys-color-on-surface: #e8e6e1;
                --md-sys-color-on-surface-variant: #a09c94;
                --md-sys-color-outline: #5c5852;
                --md-sys-color-outline-variant: #3c3a36;
            }
        }

        * { box-sizing: border-box; margin: 0; padding: 0; }

        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-size: 17px;
            color: var(--md-sys-color-on-surface);
            background-color: var(--md-sys-color-surface);
            padding: 16px;
            line-height: 1.5;
        }

        /* Panel Header */
        .panel-header {
            text-align: center;
            margin-bottom: 16px;
        }

        /* 输入框通用样式 */
        input[type="text"], textarea, .description-input {
            border: 1.5px solid var(--md-sys-color-outline) !important;
            outline: none !important;
            background: var(--md-sys-color-surface) !important;
        }

        input[type="text"]:focus, textarea:focus, .description-input:focus {
            border-color: var(--md-sys-color-primary) !important;
            box-shadow: 0 0 0 2px rgba(26, 115, 232, 0.2) !important;
        }

        .panel { display: none; }
        .panel.active { display: block; }

        /* 列表容器 - 居中 */
        .scaffold-list, .config-grid {
            max-width: 480px;
            margin: 0 auto;
        }

        /* 列表项 - 简洁紧凑 */
        .scaffold-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 12px 16px;
            background: var(--md-sys-color-surface-variant);
            border: 1px solid var(--md-sys-color-outline-variant);
            border-radius: var(--md-sys-shape-corner-medium);
            margin-bottom: 8px;
            transition: all 0.15s ease;
        }

        .scaffold-item:hover {
            border-color: var(--md-sys-color-primary);
            background: var(--md-sys-color-primary-container);
        }

        .scaffold-item .scaffold-info {
            flex: 1;
            min-width: 0;
        }

        .scaffold-item h3 {
            font-size: 15px;
            font-weight: 500;
            margin-bottom: 2px;
            color: var(--md-sys-color-on-surface);
        }

        .scaffold-item p {
            font-size: 14px;
            color: var(--md-sys-color-on-surface-variant);
        }

        .scaffold-item .file-count {
            font-size: 13px;
            color: var(--md-sys-color-primary);
            margin-top: 4px;
            font-weight: 500;
        }

        .scaffold-item .btn-group {
            display: flex;
            flex-direction: column;
            gap: 4px;
            flex-shrink: 0;
        }

        /* MD3 Buttons */
        .btn {
            padding: 8px 16px;
            background: transparent;
            color: var(--md-sys-color-primary);
            border: 1px solid var(--md-sys-color-outline);
            border-radius: var(--md-sys-shape-corner-extra-large);
            cursor: pointer;
            font-size: 15px;
            font-weight: 500;
            transition: all 0.15s ease;
        }

        .btn:hover {
            background: var(--md-sys-color-primary-container);
        }

        .btn.generate-btn {
            padding: 5px 10px;
            font-size: 13px;
            background: #7c8a99;
            color: #ffffff;
            border: none;
            border-radius: 2px;
            white-space: nowrap;
        }

        .btn.generate-btn:hover {
            background: #6a7a8a;
            box-shadow: var(--md-sys-elevation-1);
        }

        .btn.danger {
            color: var(--md-sys-color-error);
            border-color: var(--md-sys-color-error);
        }

        .btn.danger:hover {
            background: rgba(217, 48, 37, 0.08);
        }

        /* MD3 Filled Tonal Button */
        .btn.tonal {
            background: #7c8a99;
            color: #ffffff;
            border: 1px solid #6a7a8a;
            border-radius: 3px;
        }

        /* MD3 Text Fields */
        .text-field {
            flex: 1;
            padding: 10px 12px;
            background: var(--md-sys-color-surface);
            border-radius: var(--md-sys-shape-corner-small);
            color: var(--md-sys-color-on-surface);
            font-size: 15px;
        }

        .add-form {
            display: flex;
            gap: 8px;
            margin-top: 12px;
            max-width: 480px;
            margin-left: auto;
            margin-right: auto;
        }

        .add-form input {
            flex: 1;
            padding: 10px 12px;
            background: var(--md-sys-color-surface);
            border-radius: var(--md-sys-shape-corner-small);
            color: var(--md-sys-color-on-surface);
            font-size: 15px;
        }

        .add-form input::placeholder {
            color: var(--md-sys-color-on-surface-variant);
        }

        /* Empty State */
        .empty-state {
            text-align: center;
            padding: 32px 24px;
            color: var(--md-sys-color-on-surface-variant);
            max-width: 480px;
            margin: 0 auto;
        }

        .empty-state svg {
            width: 48px;
            height: 48px;
            margin-bottom: 12px;
            opacity: 0.5;
            fill: var(--md-sys-color-on-surface-variant);
        }

        .empty-state p {
            font-size: 15px;
        }

        /* Config Section */
        .config-section {
            margin-bottom: 20px;
        }

        .config-section h3 {
            font-size: 15px;
            font-weight: 500;
            margin-bottom: 12px;
            color: var(--md-sys-color-primary);
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }

        .config-item {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 10px 14px;
            background: var(--md-sys-color-surface-variant);
            border: 1px solid var(--md-sys-color-outline-variant);
            border-radius: var(--md-sys-shape-corner-medium);
            margin-bottom: 6px;
            transition: all 0.15s ease;
        }

        .config-item:hover {
            border-color: var(--md-sys-color-primary);
            background: var(--md-sys-color-primary-container);
        }

        .config-item .name {
            font-size: 15px;
            font-weight: 500;
            color: var(--md-sys-color-on-surface);
            white-space: nowrap;
        }

        .config-item .value {
            font-size: 15px;
            color: var(--md-sys-color-on-surface-variant);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            flex: 1;
            min-width: 0;
            max-width: 200px;
        }

        .config-actions {
            display: flex;
            gap: 6px;
            flex-shrink: 0;
            margin-left: auto;
        }

        /* Modal */
        .modal {
            display: none;
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: rgba(0, 0, 0, 0.5);
            z-index: 1000;
            align-items: center;
            justify-content: center;
            animation: fadeIn 0.15s ease;
        }

        .modal.active { display: flex; }

        .modal-content {
            background: var(--md-sys-color-surface);
            border-radius: var(--md-sys-shape-corner-large);
            padding: 20px;
            width: 95%;
            max-width: 1000px;
            height: 90vh;
            max-height: 90vh;
            overflow-y: auto;
            box-shadow: 0 8px 32px rgba(0,0,0,0.24);
            animation: slideUp 0.2s ease;
        }

        @keyframes fadeIn {
            from { opacity: 0; }
            to { opacity: 1; }
        }

        @keyframes slideUp {
            from { opacity: 0; transform: translateY(16px); }
            to { opacity: 1; transform: translateY(0); }
        }

        .modal-content h3 {
            margin-bottom: 16px;
            font-size: 18px;
            font-weight: 500;
            color: var(--md-sys-color-on-surface);
        }

        .modal-content textarea {
            width: 100%;
            min-height: 200px;
            padding: 12px;
            background: var(--md-sys-color-surface-variant);
            border-radius: var(--md-sys-shape-corner-small);
            color: var(--md-sys-color-on-surface);
            font-family: 'Roboto Mono', 'Consolas', monospace;
            font-size: 15px;
            resize: vertical;
            line-height: 1.5;
        }

        .modal-actions {
            display: flex;
            justify-content: flex-end;
            gap: 8px;
            margin-top: 16px;
        }

        .tag {
            display: inline-block;
            padding: 2px 8px;
            background: var(--md-sys-color-primary-container);
            color: var(--md-sys-color-on-primary-container);
            border-radius: var(--md-sys-shape-corner-small);
            font-size: 13px;
            font-weight: 500;
            margin-left: 6px;
        }

        .hint {
            text-align: center;
            font-size: 14px;
            color: var(--md-sys-color-on-surface-variant);
            margin-top: 8px;
            max-width: 480px;
            margin-left: auto;
            margin-right: auto;
        }
    </style>
</head>
<body>
    <div id="scaffolds-panel" class="panel active">
        <div class="panel-header">
            <button class="btn tonal" id="open-settings-btn">⚙️ Settings</button>
        </div>
        <div class="scaffold-list" id="scaffold-list"></div>
    </div>

    <div id="config-panel" class="panel">
        <div class="config-section">
            <h3>📝 Constants</h3>
            <div id="constants-list"></div>
            <div class="add-form">
                <input type="text" id="new-constant-key" placeholder="Name (e.g., user)">
                <input type="text" id="new-constant-value" placeholder="Value">
                <button class="btn primary" id="add-constant-btn">Add</button>
            </div>
        </div>

        <div class="config-section">
            <h3>📄 File Templates</h3>
            <div id="templates-list"></div>
            <div class="add-form">
                <input type="text" id="new-template-pattern" placeholder="Pattern (e.g., *.cpp)">
                <button class="btn primary" id="add-template-btn">Add</button>
            </div>
        </div>

        <div class="config-section">
            <h3>🏗️ Scaffolds</h3>
            <div id="scaffolds-config-list"></div>
            <div class="add-form">
                <input type="text" id="new-scaffold-name" placeholder="Name">
                <button class="btn primary" id="add-scaffold-btn">Add</button>
            </div>
        </div>
    </div>

    <!-- Edit Modal -->
    <div class="modal" id="edit-modal">
        <div class="modal-content">
            <h3 id="modal-title">Edit</h3>
            <!-- 普通编辑模式 -->
            <textarea id="modal-textarea"></textarea>
            <!-- 脚手架编辑模式 -->
            <div id="scaffold-editor" class="scaffold-editor" style="display: none;">
                <h4>Description</h4>
                <input type="text" id="scaffold-description" class="description-input" placeholder="Description">
                <h4>Files</h4>
                <div class="file-list" id="scaffold-file-list"></div>
                <div class="add-file-form">
                    <input type="text" id="new-file-path" placeholder="File path (e.g., src/main.cpp)">
                    <button class="btn primary" id="add-file-btn">Add File</button>
                </div>
            </div>
            <div class="modal-actions">
                <button class="btn" id="modal-cancel">Cancel</button>
                <button class="btn primary" id="modal-save">Save</button>
            </div>
        </div>
    </div>

    <!-- 文件编辑模态框 -->
    <div class="modal" id="file-modal">
        <div class="modal-content">
            <h3 id="file-modal-title">Edit File</h3>
            <textarea id="file-textarea"></textarea>
            <div class="modal-actions">
                <button class="btn" id="file-modal-cancel">Cancel</button>
                <button class="btn primary" id="file-modal-save">Save</button>
            </div>
        </div>
    </div>

    <script>
        const vscode = acquireVsCodeApi();
        let config = { constants: {}, fileTemplates: {}, scaffolds: {} };
        let modalCallback = null;

        // Settings button opens settings panel
        document.getElementById('open-settings-btn').addEventListener('click', () => {
            vscode.postMessage({ command: 'openSettings' });
        });

        // Request config on load
        vscode.postMessage({ command: 'getConfig' });

        // Handle messages from extension
        window.addEventListener('message', event => {
            const message = event.data;
            if (message.command === 'config') {
                config = message.data;
                renderAll();
            }
        });

        function renderAll() {
            renderScaffolds();
            renderConstants();
            renderTemplates();
            renderScaffoldsConfig();
        }

        function renderScaffolds() {
            const list = document.getElementById('scaffold-list');
            const scaffolds = config.scaffolds || {};
            const names = Object.keys(scaffolds);

            if (names.length === 0) {
                list.innerHTML = '<div class="empty-state"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 6h-8l-2-2H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-1 12H5c-.55 0-1-.45-1-1V9c0-.55.45-1 1-1h14c.55 0 1 .45 1 1v8c0 .55-.45 1-1 1z"/></svg><p>No scaffolds available</p></div>';
                return;
            }

            list.innerHTML = names.map(name => {
                const scaffold = scaffolds[name];
                const fileCount = Object.keys(scaffold.files || {}).length;
                return '<div class="scaffold-item" data-name="' + name + '">' +
                    '<div class="scaffold-info">' +
                        '<h3>' + name + '</h3>' +
                        '<p>' + (scaffold.description || 'No description') + '</p>' +
                        '<div class="file-count">📁 ' + fileCount + ' files</div>' +
                    '</div>' +
                    '<div class="btn-group">' +
                        '<button class="btn generate-btn" data-name="' + name + '">Generate</button>' +
                        '<button class="btn generate-btn" data-name="' + name + '" data-action="at">Generate At</button>' +
                    '</div>' +
                '</div>';
            }).join('');

            list.querySelectorAll('.generate-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const isAt = btn.dataset.action === 'at';
                    const command = isAt ? 'createScaffoldAt' : 'createScaffold';
                    vscode.postMessage({ command: command, scaffoldName: btn.dataset.name });
                });
            });
        }

        function renderConstants() {
            const list = document.getElementById('constants-list');
            const constants = config.constants || {};
            const keys = Object.keys(constants);

            if (keys.length === 0) {
                list.innerHTML = '<div class="empty-state" style="padding: 20px;"><p>No constants defined</p></div>';
                return;
            }

            list.innerHTML = keys.map(key =>
                '<div class="config-item">' +
                    '<span class="name">' + key + '</span>' +
                    '<span class="value">' + constants[key] + '</span>' +
                    '<div class="config-actions">' +
                        '<button class="btn" data-action="edit-constant" data-key="' + key + '">Edit</button>' +
                        '<button class="btn danger" data-action="delete-constant" data-key="' + key + '">✕</button>' +
                    '</div>' +
                '</div>'
            ).join('');

            attachConfigListeners(list, 'constant');
        }

        function renderTemplates() {
            const list = document.getElementById('templates-list');
            const templates = config.fileTemplates || {};
            const patterns = Object.keys(templates);

            if (patterns.length === 0) {
                list.innerHTML = '<div class="empty-state" style="padding: 20px;"><p>No templates defined</p></div>';
                return;
            }

            list.innerHTML = patterns.map(pattern =>
                '<div class="config-item">' +
                    '<span class="name">' + pattern + '</span>' +
                    '<div class="config-actions">' +
                        '<button class="btn" data-action="edit-template" data-key="' + pattern + '">Edit</button>' +
                        '<button class="btn danger" data-action="delete-template" data-key="' + pattern + '">✕</button>' +
                    '</div>' +
                '</div>'
            ).join('');

            attachConfigListeners(list, 'template');
        }

        function renderScaffoldsConfig() {
            const list = document.getElementById('scaffolds-config-list');
            const scaffolds = config.scaffolds || {};
            const names = Object.keys(scaffolds);

            if (names.length === 0) {
                list.innerHTML = '<div class="empty-state" style="padding: 20px;"><p>No scaffolds defined</p></div>';
                return;
            }

            list.innerHTML = names.map(name => {
                const scaffold = scaffolds[name];
                const fileCount = Object.keys(scaffold.files || {}).length;
                return '<div class="config-item">' +
                    '<span class="name">' + name + ' <span class="tag">' + fileCount + ' files</span></span>' +
                    '<div class="config-actions">' +
                        '<button class="btn" data-action="edit-scaffold" data-key="' + name + '">Edit</button>' +
                        '<button class="btn danger" data-action="delete-scaffold" data-key="' + name + '">✕</button>' +
                    '</div>' +
                '</div>';
            }).join('');

            attachConfigListeners(list, 'scaffold');
        }

        function attachConfigListeners(list, type) {
            console.log('[SIDEBAR WEBVIEW] attachConfigListeners called for type: ' + type);
            list.querySelectorAll('[data-action]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const action = btn.dataset.action;
                    const key = btn.dataset.key;
                    console.log('[SIDEBAR WEBVIEW] Button clicked: action=' + action + ', key=' + key + ', expected delete=' + ('delete-' + type));

                    if (action === 'edit-' + type) {
                        showModal('Edit ' + type + ': ' + key, type, key);
                    } else if (action === 'delete-' + type) {
                        deleteConfig(type, key);
                    }
                });
            });
        }

        function showModal(title, type, key) {
            const modal = document.getElementById('edit-modal');
            const titleEl = document.getElementById('modal-title');
            const textarea = document.getElementById('modal-textarea');

            titleEl.textContent = title;

            let currentValue = '';
            if (type === 'constant') {
                currentValue = config.constants[key] || '';
            } else if (type === 'template') {
                currentValue = config.fileTemplates[key] || '';
            } else if (type === 'scaffold') {
                currentValue = JSON.stringify(config.scaffolds[key], null, 2);
            }

            textarea.value = currentValue;
            modal.classList.add('active');
            textarea.focus();

            modalCallback = () => {
                const newValue = textarea.value;
                if (type === 'constant') {
                    config.constants[key] = newValue;
                    vscode.postMessage({ command: 'updateConfig', config: { constants: config.constants } });
                } else if (type === 'template') {
                    config.fileTemplates[key] = newValue;
                    vscode.postMessage({ command: 'updateConfig', config: { fileTemplates: config.fileTemplates } });
                } else if (type === 'scaffold') {
                    try {
                        config.scaffolds[key] = JSON.parse(newValue);
                        vscode.postMessage({ command: 'updateConfig', config: { scaffolds: config.scaffolds } });
                    } catch (e) {
                        alert('Invalid JSON: ' + e.message);
                        return false;
                    }
                }
                return true;
            };
        }

        function hideModal() {
            document.getElementById('edit-modal').classList.remove('active');
            modalCallback = null;
        }

        function deleteConfig(type, key) {
            console.log('[SIDEBAR WEBVIEW] deleteConfig called: type=' + type + ', key=' + key);
            vscode.postMessage({ command: 'deleteItem', type: type, key: key });
        }

        // Modal events
        document.getElementById('modal-cancel').addEventListener('click', hideModal);
        document.getElementById('modal-save').addEventListener('click', () => {
            if (modalCallback && modalCallback()) {
                hideModal();
            }
        });

        // Add buttons
        document.getElementById('add-constant-btn').addEventListener('click', () => {
            const key = document.getElementById('new-constant-key').value.trim();
            const value = document.getElementById('new-constant-value').value.trim();
            if (key && value) {
                config.constants[key] = value;
                vscode.postMessage({ command: 'updateConfig', config: { constants: config.constants } });
                document.getElementById('new-constant-key').value = '';
                document.getElementById('new-constant-value').value = '';
            }
        });

        document.getElementById('add-template-btn').addEventListener('click', () => {
            const pattern = document.getElementById('new-template-pattern').value.trim();
            if (pattern) {
                showModal('Add Template: ' + pattern, 'template', pattern);
            }
        });

        document.getElementById('add-scaffold-btn').addEventListener('click', () => {
            const name = document.getElementById('new-scaffold-name').value.trim();
            if (name) {
                config.scaffolds[name] = { description: '', files: {} };
                showModal('Edit Scaffold: ' + name, 'scaffold', name);
                document.getElementById('new-scaffold-name').value = '';
            }
        });
    </script>
</body>
</html>`;
    }
}

/**
 * 独立的设置面板
 */
class SettingsPanel {
    public static currentPanel: SettingsPanel | undefined;
    public static readonly viewType = 'fileTemplatesPro.settings';

    private readonly _panel: vscode.WebviewPanel;
    private readonly _extensionUri: vscode.Uri;
    private _disposables: vscode.Disposable[] = [];

    public static createOrShow(extensionUri: vscode.Uri): void {
        const column = vscode.window.activeTextEditor
            ? vscode.window.activeTextEditor.viewColumn
            : undefined;

        if (SettingsPanel.currentPanel) {
            SettingsPanel.currentPanel._panel.reveal(column);
            SettingsPanel.currentPanel._sendConfig();
            return;
        }

        const panel = vscode.window.createWebviewPanel(
            SettingsPanel.viewType,
            'File Templates Pro - Settings',
            column || vscode.ViewColumn.One,
            {
                enableScripts: true,
                retainContextWhenHidden: true,
            }
        );

        SettingsPanel.currentPanel = new SettingsPanel(panel, extensionUri);
    }

    private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri) {
        this._panel = panel;
        this._extensionUri = extensionUri;

        this._update();

        this._panel.onDidDispose(() => this.dispose(), null, this._disposables);

        this._panel.webview.onDidReceiveMessage(
            async (message: WebviewMessage) => {
                switch (message.command) {
                    case 'getConfig':
                        this._sendConfig();
                        break;
                    case 'updateConfig':
                        await this._handleUpdateConfig(message.config);
                        break;
                    case 'deleteItem':
                        await this._handleDeleteItem(message.type, message.key);
                        break;
                    case 'restoreDefaults':
                        await this._handleRestoreDefaults();
                        break;
                    case 'generateDefaultTemplates':
                        await this._handleGenerateDefaultTemplates();
                        break;
                    case 'generateDefaultScaffolds':
                        await this._handleGenerateDefaultScaffolds();
                        break;
                }
            },
            null,
            this._disposables
        );
    }

    private _sendConfig(): void {
        const config = getConfig();
        this._panel.webview.postMessage({ command: 'config', data: config });
    }

    private async _handleUpdateConfig(config: Partial<PluginConfig>): Promise<void> {
        const vscodeConfig = vscode.workspace.getConfiguration('fileTemplatesPro');

        if (config.constants !== undefined) {
            await vscodeConfig.update('constants', config.constants, vscode.ConfigurationTarget.Global);
        }
        if (config.fileTemplates !== undefined) {
            await vscodeConfig.update('fileTemplates', config.fileTemplates, vscode.ConfigurationTarget.Global);
        }
        if (config.scaffolds !== undefined) {
            await vscodeConfig.update('scaffolds', config.scaffolds, vscode.ConfigurationTarget.Global);
        }

        this._sendConfig();
        // 只有脚手架变化时才刷新活动栏面板
        if (config.scaffolds !== undefined) {
            TemplatesWebViewProvider.instance?.refresh();
        }
    }

    private async _handleDeleteItem(type: 'constant' | 'template' | 'scaffold', key: string): Promise<void> {
        console.log(`[DEBUG SettingsPanel] _handleDeleteItem called: type=${type}, key=${key}`);
        const confirm = await vscode.window.showWarningMessage(
            `Delete "${key}"?`,
            { modal: true },
            'Delete'
        );
        console.log(`[DEBUG SettingsPanel] confirm result: ${confirm}`);
        if (confirm !== 'Delete') { return; }

        const vscodeConfig = vscode.workspace.getConfiguration('fileTemplatesPro');
        try {
            if (type === 'constant') {
                const existing = vscodeConfig.get<ConstantsConfig>('constants') || {};
                const constants = { ...existing };
                delete constants[key];
                await vscodeConfig.update('constants', constants, vscode.ConfigurationTarget.Global);
            } else if (type === 'template') {
                const existing = vscodeConfig.get<FileTemplatesConfig>('fileTemplates') || {};
                const templates = { ...existing };
                delete templates[key];
                await vscodeConfig.update('fileTemplates', templates, vscode.ConfigurationTarget.Global);
            } else if (type === 'scaffold') {
                const existing = vscodeConfig.get<Record<string, ScaffoldConfig>>('scaffolds') || {};
                const scaffolds = { ...existing };
                delete scaffolds[key];
                await vscodeConfig.update('scaffolds', scaffolds, vscode.ConfigurationTarget.Global);
            }
            console.log(`[DEBUG SettingsPanel] Delete successful, sending config update`);
            this._sendConfig();
            // 只有脚手架变化时才刷新活动栏面板
            if (type === 'scaffold') {
                TemplatesWebViewProvider.instance?.refresh();
            }
        } catch (e) {
            console.error(`[DEBUG SettingsPanel] Delete failed:`, e);
            vscode.window.showErrorMessage('Failed to delete: ' + e);
        }
    }

    private async _handleRestoreDefaults(): Promise<void> {
        const confirm = await vscode.window.showWarningMessage(
            'Generate default templates and scaffolds?',
            { modal: true },
            'Generate'
        );
        if (confirm !== 'Generate') { return; }

        await restoreDefaultConfig();
        this._sendConfig();
        vscode.window.showInformationMessage('Default templates and scaffolds generated.');
    }

    private async _handleGenerateDefaultTemplates(): Promise<void> {
        const confirm = await vscode.window.showWarningMessage(
            'Generate default file templates?',
            { modal: true },
            'Generate'
        );
        if (confirm !== 'Generate') { return; }

        await generateDefaultTemplates();
        this._sendConfig();
        vscode.window.showInformationMessage('Default file templates generated.');
    }

    private async _handleGenerateDefaultScaffolds(): Promise<void> {
        const confirm = await vscode.window.showWarningMessage(
            'Generate default scaffolds?',
            { modal: true },
            'Generate'
        );
        if (confirm !== 'Generate') { return; }

        await generateDefaultScaffolds();
        this._sendConfig();
        vscode.window.showInformationMessage('Default scaffolds generated.');
    }

    private _update(): void {
        this._panel.webview.html = this._getHtmlForWebview();
        this._sendConfig();
    }

    public dispose(): void {
        SettingsPanel.currentPanel = undefined;
        this._panel.dispose();
        while (this._disposables.length) {
            const x = this._disposables.pop();
            if (x) { x.dispose(); }
        }
    }

    private _getHtmlForWebview(): string {
        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>File Templates Pro - Settings</title>
    <style>
        :root {
            /* 温暖奶油灰配色方案 - 柔和护眼 */
            --md-sys-color-primary: #1a73e8;
            --md-sys-color-on-primary: #ffffff;
            --md-sys-color-primary-container: #d4e5f9;
            --md-sys-color-on-primary-container: #1557b0;
            --md-sys-color-secondary: #5f6368;
            --md-sys-color-on-secondary: #ffffff;
            --md-sys-color-secondary-container: #e8e6e1;
            --md-sys-color-on-secondary-container: #3c4043;
            --md-sys-color-surface: #f5f3ef;
            --md-sys-color-surface-dim: #e5e3de;
            --md-sys-color-surface-bright: #faf8f5;
            --md-sys-color-surface-container-lowest: #ffffff;
            --md-sys-color-surface-container-low: #f8f6f2;
            --md-sys-color-surface-container: #f0ede8;
            --md-sys-color-surface-container-high: #e8e5e0;
            --md-sys-color-surface-container-highest: #e0ddd8;
            --md-sys-color-on-surface: #2d2a26;
            --md-sys-color-on-surface-variant: #5c5852;
            --md-sys-color-outline: #c9c5be;
            --md-sys-color-outline-variant: #ddd9d2;
            --md-sys-color-error: #c5221f;
            --md-sys-color-error-container: #f9dedc;
            --md-sys-shape-corner-small: 6px;
            --md-sys-shape-corner-medium: 8px;
            --md-sys-shape-corner-large: 12px;
            --md-sys-shape-corner-extra-large: 20px;
            --md-sys-elevation-1: 0 1px 2px 0 rgba(60,56,54,0.08), 0 1px 3px 1px rgba(60,56,54,0.06);
            --md-sys-elevation-2: 0 1px 2px 0 rgba(60,56,54,0.12), 0 2px 6px 2px rgba(60,56,54,0.08);
            --md-sys-elevation-3: 0 4px 8px 3px rgba(60,56,54,0.12), 0 1px 3px 1px rgba(60,56,54,0.08);
        }
        @media (prefers-color-scheme: dark) {
            :root {
                --md-sys-color-primary: #8ab4f8;
                --md-sys-color-on-primary: #174ea6;
                --md-sys-color-primary-container: #1a3a5c;
                --md-sys-color-on-primary-container: #aecbfa;
                --md-sys-color-secondary: #9aa0a6;
                --md-sys-color-on-secondary: #2d3236;
                --md-sys-color-secondary-container: #2d3236;
                --md-sys-color-on-secondary-container: #dadce0;
                --md-sys-color-surface: #1c1b19;
                --md-sys-color-surface-dim: #131210;
                --md-sys-color-surface-bright: #2a2926;
                --md-sys-color-surface-container-lowest: #141210;
                --md-sys-color-surface-container-low: #1e1c1a;
                --md-sys-color-surface-container: #222019;
                --md-sys-color-surface-container-high: #2c2a24;
                --md-sys-color-surface-container-highest: #36342e;
                --md-sys-color-on-surface: #e8e6e1;
                --md-sys-color-on-surface-variant: #a09c94;
                --md-sys-color-outline: #5c5852;
                --md-sys-color-outline-variant: #3c3a36;
                --md-sys-color-error: #f28b82;
                --md-sys-color-error-container: #5c2622;
            }
            .btn.tonal {
                background: #6a7a8a;
                color: #ffffff;
                border: 1px solid #5a6a7a;
                border-radius: 3px;
            }
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-size: 17px;
            color: var(--md-sys-color-on-surface);
            background-color: var(--md-sys-color-surface);
            padding: 16px;
            max-width: 1200px;
            margin: 0 auto;
            line-height: 1.5;
        }

        /* 输入框通用样式 */
        input[type="text"], textarea {
            border: 1.5px solid var(--md-sys-color-outline) !important;
            outline: none !important;
        }
        input[type="text"]:focus, textarea:focus {
            border-color: var(--md-sys-color-primary) !important;
            box-shadow: 0 0 0 2px rgba(26, 115, 232, 0.2) !important;
        }

        /* MD3 Tabs */
        .tabs {
            display: flex;
            gap: 0;
            margin-bottom: 16px;
            background: var(--md-sys-color-surface-container);
            border-radius: var(--md-sys-shape-corner-extra-large);
            padding: 4px;
        }

        .tab {
            flex: 1;
            padding: 8px 16px;
            background: transparent;
            color: var(--md-sys-color-on-surface-variant);
            border: none;
            border-radius: var(--md-sys-shape-corner-extra-large);
            cursor: pointer;
            font-size: 15px;
            font-weight: 500;
            transition: all 0.15s ease;
        }

        .tab:hover { background: var(--md-sys-color-surface-container-high); }

        .tab.active {
            background: var(--md-sys-color-primary);
            color: var(--md-sys-color-on-primary);
        }

        /* Panel */
        .panel { display: none; }
        .panel.active { display: block; }

        /* Section Card */
        .config-section {
            background: var(--md-sys-color-surface-container);
            border: 1px solid var(--md-sys-color-outline-variant);
            border-radius: var(--md-sys-shape-corner-medium);
            padding: 12px;
        }

        .config-grid { 
            display: grid; 
            gap: 6px; 
            max-width: 520px;
            margin: 0 auto;
        }

        /* List Item */
        .config-item {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 8px 12px;
            background: var(--md-sys-color-surface);
            border: 1px solid var(--md-sys-color-outline-variant);
            border-radius: var(--md-sys-shape-corner-small);
            transition: all 0.15s ease;
        }

        .config-item:hover { 
            background: var(--md-sys-color-primary-container);
            border-color: var(--md-sys-color-primary);
        }

        .config-item .name {
            font-size: 15px;
            font-weight: 500;
            color: var(--md-sys-color-on-surface);
            white-space: nowrap;
        }

        .config-item .value {
            font-size: 15px;
            color: var(--md-sys-color-on-surface-variant);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            flex: 1;
            min-width: 0;
            max-width: 200px;
        }

        .config-actions { 
            display: flex; 
            gap: 6px; 
            flex-shrink: 0;
            margin-left: auto;
        }

        /* Buttons */
        .btn {
            padding: 8px 16px;
            background: transparent;
            color: var(--md-sys-color-primary);
            border: 1px solid var(--md-sys-color-outline);
            border-radius: var(--md-sys-shape-corner-medium);
            cursor: pointer;
            font-size: 15px;
            font-weight: 500;
            transition: all 0.15s ease;
        }

        .btn:hover { background: var(--md-sys-color-primary-container); }

        .btn.tonal {
            background: #7c8a99;
            color: #ffffff;
            border: 1px solid #6a7a8a;
            border-radius: 3px;
        }

        .btn.danger {
            color: var(--md-sys-color-error);
            border-color: var(--md-sys-color-error);
        }

        .btn.danger:hover { background: rgba(217, 48, 37, 0.08); }

        /* Text Field */
        .add-form {
            display: flex;
            gap: 8px;
            margin-top: 10px;
        }

        .add-form input {
            flex: 1;
            padding: 8px 12px;
            background: var(--md-sys-color-surface);
            border-radius: var(--md-sys-shape-corner-small);
            color: var(--md-sys-color-on-surface);
            font-size: 15px;
        }

        .add-form input::placeholder { color: var(--md-sys-color-on-surface-variant); }

        .hint {
            font-size: 14px;
            color: var(--md-sys-color-on-surface-variant);
            margin-top: 8px;
            text-align: center;
        }

        /* Modal */
        .modal {
            display: none;
            position: fixed;
            top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(0, 0, 0, 0.5);
            z-index: 1000;
            align-items: center;
            justify-content: center;
            animation: fadeIn 0.15s ease;
        }
        .modal.active { display: flex; }

        .modal-content {
            background: var(--md-sys-color-surface);
            border-radius: var(--md-sys-shape-corner-large);
            padding: 20px;
            width: 95%;
            max-width: 1000px;
            height: 90vh;
            max-height: 90vh;
            overflow-y: auto;
            box-shadow: 0 8px 32px rgba(0,0,0,0.24);
            animation: slideUp 0.2s ease;
            display: flex;
            flex-direction: column;
        }

        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes slideUp { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }

        .modal-content h3 {
            margin-bottom: 12px;
            font-size: 18px;
            font-weight: 500;
            color: var(--md-sys-color-on-surface);
        }

        .modal-content textarea {
            width: 100%;
            flex: 1;
            min-height: 200px;
            padding: 12px;
            background: var(--md-sys-color-surface-container);
            border-radius: var(--md-sys-shape-corner-small);
            color: var(--md-sys-color-on-surface);
            font-family: 'Roboto Mono', 'Consolas', monospace;
            font-size: 15px;
            resize: none;
            line-height: 1.5;
        }

        .modal-actions {
            display: flex;
            justify-content: flex-end;
            gap: 8px;
            margin-top: 12px;
            flex-shrink: 0;
        }

        /* Scaffold Editor */
        .scaffold-editor {
            flex: 1;
            display: flex;
            flex-direction: column;
            overflow: hidden;
        }

        .scaffold-editor .description-input {
            width: 100%;
            padding: 10px 12px;
            background: var(--md-sys-color-surface-container);
            border: 1.5px solid var(--md-sys-color-outline);
            border-radius: var(--md-sys-shape-corner-small);
            color: var(--md-sys-color-on-surface);
            font-size: 15px;
            margin-bottom: 12px;
        }

        .scaffold-editor .description-input:focus {
            outline: none;
            border-color: var(--md-sys-color-primary);
            box-shadow: 0 0 0 2px rgba(26, 115, 232, 0.2);
        }

        .scaffold-editor h4 {
            font-size: 15px;
            font-weight: 500;
            color: var(--md-sys-color-primary);
            margin-bottom: 8px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }

        .file-list {
            flex: 1;
            overflow-y: auto;
            background: var(--md-sys-color-surface-container);
            border: 1px solid var(--md-sys-color-outline-variant);
            border-radius: var(--md-sys-shape-corner-medium);
            padding: 8px;
            margin-bottom: 12px;
        }

        .file-item {
            display: flex;
            align-items: center;
            padding: 8px 12px;
            background: var(--md-sys-color-surface);
            border: 1px solid var(--md-sys-color-outline-variant);
            border-radius: var(--md-sys-shape-corner-small);
            margin-bottom: 4px;
            transition: all 0.15s ease;
        }

        .file-item:hover {
            border-color: var(--md-sys-color-primary);
            background: var(--md-sys-color-primary-container);
        }

        .file-item .file-path {
            flex: 1;
            font-size: 15px;
            color: var(--md-sys-color-on-surface);
            font-family: 'Roboto Mono', 'Consolas', monospace;
        }

        .file-item .file-actions {
            display: flex;
            gap: 4px;
        }

        .add-file-form {
            display: flex;
            gap: 8px;
            flex-shrink: 0;
        }

        .add-file-form input {
            flex: 1;
            padding: 8px 12px;
            background: var(--md-sys-color-surface);
            border-radius: var(--md-sys-shape-corner-small);
            color: var(--md-sys-color-on-surface);
            font-size: 15px;
        }

        /* Empty State */
        .empty-state {
            text-align: center;
            padding: 20px 16px;
            color: var(--md-sys-color-on-surface-variant);
            background: var(--md-sys-color-surface-container);
            border: 1px dashed var(--md-sys-color-outline);
            border-radius: var(--md-sys-shape-corner-small);
            font-size: 15px;
        }

        /* Chip */
        .tag {
            display: inline-block;
            padding: 2px 8px;
            background: var(--md-sys-color-primary-container);
            color: var(--md-sys-color-on-primary-container);
            border-radius: var(--md-sys-shape-corner-small);
            font-size: 14px;
            font-weight: 500;
            margin-left: 8px;
        }
    </style>
</head>
<body>
    <div class="tabs">
        <button class="tab active" data-tab="constants">Constants</button>
        <button class="tab" data-tab="templates">Templates</button>
        <button class="tab" data-tab="scaffolds">Scaffolds</button>
    </div>

    <div class="panel active" id="panel-constants">
        <div class="config-section">
            <div class="config-grid" id="constants-list"></div>
            <div class="add-form">
                <input type="text" id="new-constant-key" placeholder="Name (e.g., user)">
                <input type="text" id="new-constant-value" placeholder="Value">
                <button class="btn primary" id="add-constant-btn">Add</button>
            </div>
            <p class="hint">Use {{name}} in templates to reference constants.</p>
        </div>
    </div>

    <div class="panel" id="panel-templates">
        <div class="config-section">
            <div class="config-grid" id="templates-list"></div>
            <div class="add-form">
                <input type="text" id="new-template-pattern" placeholder="Pattern (e.g., *.cpp)">
                <button class="btn primary" id="add-template-btn">Add</button>
            </div>
            <p class="hint">Built-in: {{filename}}, {{year}}, {{month}}, {{day}}, {{hour}}, {{minute}}, {{second}}, {{weekday}}</p>
        </div>
        <div id="generate-templates-container" style="margin-top: 12px; display: none; text-align: center;">
            <button class="btn tonal" id="generate-templates-btn">Generate Default Templates</button>
        </div>
    </div>

    <div class="panel" id="panel-scaffolds">
        <div class="config-section">
            <div class="config-grid" id="scaffolds-list"></div>
            <div class="add-form">
                <input type="text" id="new-scaffold-name" placeholder="Scaffold name">
                <button class="btn primary" id="add-scaffold-btn">Add</button>
            </div>
            <p class="hint">Use paths like "src/utils/helper.ts" to create nested directories.</p>
        </div>
        <div id="generate-scaffolds-container" style="margin-top: 12px; display: none; text-align: center;">
            <button class="btn tonal" id="generate-scaffolds-btn">Generate Default Scaffolds</button>
        </div>
    </div>

    <div class="modal" id="edit-modal">
        <div class="modal-content">
            <h3 id="modal-title">Edit</h3>
            <!-- 普通编辑模式 -->
            <textarea id="modal-textarea"></textarea>
            <!-- 脚手架编辑模式 -->
            <div id="scaffold-editor" class="scaffold-editor" style="display: none;">
                <h4>Description</h4>
                <input type="text" id="scaffold-description" class="description-input" placeholder="Description">
                <h4>Files</h4>
                <div class="file-list" id="scaffold-file-list"></div>
                <div class="add-file-form">
                    <input type="text" id="new-file-path" placeholder="File path (e.g., src/main.cpp)">
                    <button class="btn primary" id="add-file-btn">Add File</button>
                </div>
            </div>
            <div class="modal-actions">
                <button class="btn" id="modal-cancel">Cancel</button>
                <button class="btn primary" id="modal-save">Save</button>
            </div>
        </div>
    </div>

    <!-- 文件编辑模态框 -->
    <div class="modal" id="file-modal">
        <div class="modal-content">
            <h3 id="file-modal-title">Edit File</h3>
            <textarea id="file-textarea"></textarea>
            <div class="modal-actions">
                <button class="btn" id="file-modal-cancel">Cancel</button>
                <button class="btn primary" id="file-modal-save">Save</button>
            </div>
        </div>
    </div>

    <script>
        const vscode = acquireVsCodeApi();
        let config = { constants: {}, fileTemplates: {}, scaffolds: {} };
        let modalCallback = null;
        let currentScaffoldName = null;
        let currentScaffold = null;
        let currentFilePath = null;

        vscode.postMessage({ command: 'getConfig' });

        window.addEventListener('message', event => {
            if (event.data.command === 'config') { config = event.data.data; renderAll(); }
        });

        // Tab switching
        document.querySelectorAll('.tab').forEach(tab => {
            tab.addEventListener('click', () => {
                document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
                document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
                tab.classList.add('active');
                document.getElementById('panel-' + tab.dataset.tab).classList.add('active');
            });
        });

        function renderAll() { renderConstants(); renderTemplates(); renderScaffolds(); }

        function renderConstants() {
            const list = document.getElementById('constants-list');
            const keys = Object.keys(config.constants || {});
            if (!keys.length) { list.innerHTML = '<div class="empty-state">No constants defined</div>'; return; }
            list.innerHTML = keys.map(k => '<div class="config-item"><span class="name">' + k + '</span><span class="value">' + esc(config.constants[k]) + '</span><div class="config-actions"><button class="btn tonal" data-action="edit-constant" data-key="' + k + '">Edit</button><button class="btn danger" data-action="delete-constant" data-key="' + k + '">Del</button></div></div>').join('');
            attach(list, 'constant');
        }

        function renderTemplates() {
            const list = document.getElementById('templates-list');
            const genContainer = document.getElementById('generate-templates-container');
            const patterns = Object.keys(config.fileTemplates || {});
            if (!patterns.length) {
                list.innerHTML = '<div class="empty-state">No templates defined</div>';
                genContainer.style.display = 'block';
            } else {
                list.innerHTML = patterns.map(p => '<div class="config-item"><span class="name">' + p + '</span><div class="config-actions"><button class="btn tonal" data-action="edit-template" data-key="' + p + '">Edit</button><button class="btn danger" data-action="delete-template" data-key="' + p + '">Del</button></div></div>').join('');
                genContainer.style.display = 'none';
                attach(list, 'template');
            }
        }

        function renderScaffolds() {
            const list = document.getElementById('scaffolds-list');
            const genContainer = document.getElementById('generate-scaffolds-container');
            const names = Object.keys(config.scaffolds || {});
            if (!names.length) {
                list.innerHTML = '<div class="empty-state">No scaffolds defined</div>';
                genContainer.style.display = 'block';
            } else {
                list.innerHTML = names.map(n => '<div class="config-item"><span class="name">' + n + ' <span class="tag">' + Object.keys(config.scaffolds[n].files || {}).length + ' files</span></span><div class="config-actions"><button class="btn tonal" data-action="edit-scaffold" data-key="' + n + '">Edit</button><button class="btn danger" data-action="delete-scaffold" data-key="' + n + '">Del</button></div></div>').join('');
                genContainer.style.display = 'none';
                attach(list, 'scaffold');
            }
        }

        function attach(list, type) {
            list.querySelectorAll('[data-action]').forEach(b => {
                b.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const action = b.dataset.action;
                    const key = b.dataset.key;
                    if (action === 'edit-' + type) showModal('Edit: ' + key, type, key);
                    else if (action === 'delete-' + type) del(type, key);
                });
            });
        }

        function showModal(title, type, key) {
            document.getElementById('modal-title').textContent = title;
            const textarea = document.getElementById('modal-textarea');
            const scaffoldEditor = document.getElementById('scaffold-editor');

            if (type === 'scaffold') {
                // 脚手架编辑模式
                textarea.style.display = 'none';
                scaffoldEditor.style.display = 'flex';
                currentScaffoldName = key;
                currentScaffold = JSON.parse(JSON.stringify(config.scaffolds[key] || { description: '', files: {} }));
                document.getElementById('scaffold-description').value = currentScaffold.description || '';
                renderScaffoldFiles();
            } else {
                // 普通编辑模式
                textarea.style.display = 'block';
                scaffoldEditor.style.display = 'none';
                let v = '';
                if (type === 'constant') v = config.constants[key] || '';
                else if (type === 'template') v = config.fileTemplates[key] || '';
                textarea.value = v;
                textarea.focus();
            }

            document.getElementById('edit-modal').classList.add('active');
            modalCallback = () => {
                if (type === 'scaffold') {
                    currentScaffold.description = document.getElementById('scaffold-description').value;
                    config.scaffolds[currentScaffoldName] = currentScaffold;
                    vscode.postMessage({ command: 'updateConfig', config: { scaffolds: config.scaffolds } });
                } else {
                    const nv = textarea.value;
                    if (type === 'constant') { config.constants[key] = nv; vscode.postMessage({ command: 'updateConfig', config: { constants: config.constants } }); }
                    else if (type === 'template') { config.fileTemplates[key] = nv; vscode.postMessage({ command: 'updateConfig', config: { fileTemplates: config.fileTemplates } }); }
                }
                return true;
            };
        }

        function renderScaffoldFiles() {
            const list = document.getElementById('scaffold-file-list');
            const files = currentScaffold.files || {};
            const paths = Object.keys(files);
            if (!paths.length) {
                list.innerHTML = '<div class="empty-state">No files. Click "Add File" to add one.</div>';
                return;
            }
            list.innerHTML = paths.map(p => '<div class="file-item"><span class="file-path">' + p + '</span><div class="file-actions"><button class="btn tonal" data-file="' + p + '" data-action="edit-file">Edit</button><button class="btn danger" data-file="' + p + '" data-action="delete-file">Del</button></div></div>').join('');
            list.querySelectorAll('[data-action]').forEach(b => {
                b.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const fp = b.dataset.file;
                    const action = b.dataset.action;
                    if (action === 'edit-file') showFileEditor(fp);
                    else if (action === 'delete-file') { delete currentScaffold.files[fp]; renderScaffoldFiles(); }
                });
            });
        }

        function showFileEditor(filePath) {
            currentFilePath = filePath;
            document.getElementById('file-modal-title').textContent = 'Edit: ' + filePath;
            document.getElementById('file-textarea').value = currentScaffold.files[filePath] || '';
            document.getElementById('file-modal').classList.add('active');
            document.getElementById('file-textarea').focus();
        }

        function hideFileModal() {
            document.getElementById('file-modal').classList.remove('active');
            currentFilePath = null;
        }

        function hideModal() {
            document.getElementById('edit-modal').classList.remove('active');
            modalCallback = null;
            currentScaffoldName = null;
            currentScaffold = null;
        }

        function del(type, key) {
            vscode.postMessage({ command: 'deleteItem', type: type, key: key });
        }

        function esc(t) { const d = document.createElement('div'); d.textContent = t; return d.innerHTML; }

        // 主模态框事件
        document.getElementById('modal-cancel').addEventListener('click', hideModal);
        document.getElementById('modal-save').addEventListener('click', () => { if (modalCallback && modalCallback()) hideModal(); });

        // 文件模态框事件
        document.getElementById('file-modal-cancel').addEventListener('click', hideFileModal);
        document.getElementById('file-modal-save').addEventListener('click', () => {
            if (currentFilePath) {
                currentScaffold.files[currentFilePath] = document.getElementById('file-textarea').value;
            }
            hideFileModal();
            renderScaffoldFiles();
        });

        // 添加文件按钮
        document.getElementById('add-file-btn').addEventListener('click', () => {
            const path = document.getElementById('new-file-path').value.trim();
            if (path && !currentScaffold.files[path]) {
                currentScaffold.files[path] = '';
                document.getElementById('new-file-path').value = '';
                renderScaffoldFiles();
                showFileEditor(path);
            }
        });

        document.getElementById('add-constant-btn').addEventListener('click', () => {
            const k = document.getElementById('new-constant-key').value.trim();
            const v = document.getElementById('new-constant-value').value.trim();
            if (k && v) { config.constants[k] = v; vscode.postMessage({ command: 'updateConfig', config: { constants: config.constants } }); document.getElementById('new-constant-key').value = ''; document.getElementById('new-constant-value').value = ''; }
        });

        document.getElementById('add-template-btn').addEventListener('click', () => {
            const p = document.getElementById('new-template-pattern').value.trim();
            if (p) { showModal('Add Template: ' + p, 'template', p); document.getElementById('new-template-pattern').value = ''; }
        });

        document.getElementById('add-scaffold-btn').addEventListener('click', () => {
            const n = document.getElementById('new-scaffold-name').value.trim();
            if (n) { config.scaffolds[n] = { description: '', files: {} }; showModal('Edit Scaffold: ' + n, 'scaffold', n); document.getElementById('new-scaffold-name').value = ''; }
        });

        document.getElementById('generate-templates-btn').addEventListener('click', () => {
            vscode.postMessage({ command: 'generateDefaultTemplates' });
        });

        document.getElementById('generate-scaffolds-btn').addEventListener('click', () => {
            vscode.postMessage({ command: 'generateDefaultScaffolds' });
        });
    </script>
</body>
</html>`;
    }
}

// 导出打开设置面板的函数
let _globalExtensionUri: vscode.Uri | undefined;

export function setExtensionUri(uri: vscode.Uri): void {
    _globalExtensionUri = uri;
}

export function openSettingsPanel(): void {
    if (_globalExtensionUri) {
        SettingsPanel.createOrShow(_globalExtensionUri);
    }
}
