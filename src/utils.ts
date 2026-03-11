import * as vscode from 'vscode';

/**
 * 从完整路径获取文件名
 */
export function getFilename(filepath: string): string {
    return filepath.split(/[\\/]/).pop() || '';
}

/**
 * 获取工作区根路径
 */
export function getWorkspaceRoot(): string | undefined {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    return workspaceFolders?.[0]?.uri.fsPath;
}
