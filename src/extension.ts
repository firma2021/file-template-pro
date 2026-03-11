import * as vscode from 'vscode';
import { addFileHeader } from './file-header';
import { createScaffold } from './scaffold';
import { TemplatesWebViewProvider, setExtensionUri } from './webview';

export function activate(context: vscode.ExtensionContext): void
{
    console.log('File Templates Pro: Extension activated');

    // 设置扩展URI，用于打开设置面板
    setExtensionUri(context.extensionUri);

    // 注册 Webview View Provider
    const provider = new TemplatesWebViewProvider(context.extensionUri);
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider(TemplatesWebViewProvider.viewType, provider)
    );

    // 注册命令: 创建脚手架
    context.subscriptions.push(
        vscode.commands.registerCommand('fileTemplatesPro.createScaffold', createScaffold)
    );

    // 注册命令: 打开模板面板
    context.subscriptions.push(
        vscode.commands.registerCommand('fileTemplatesPro.openPanel', () => {
            vscode.commands.executeCommand('workbench.view.extension.fileTemplatesPro');
        })
    );

    // 监听文件创建事件
    context.subscriptions.push(
        vscode.workspace.onDidCreateFiles(async (e) =>
        {
            console.log('File Templates Pro: Files created:', e.files.map(f => f.fsPath));
            for (const file of e.files)
            {
                await addFileHeader(file);
            }
        })
    );
}

export function deactivate(): void { }
