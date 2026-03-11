import * as vscode from 'vscode';
import { getConfig, ScaffoldConfig, renderTemplate, getRequiredVariables, PluginConfig } from './config';

/**
 * 弹出目录选择对话框
 */
export async function selectDirectory(): Promise<vscode.Uri | undefined> {
    const workspaceFolders = vscode.workspace.workspaceFolders;
    
    if (!workspaceFolders || workspaceFolders.length === 0) {
        vscode.window.showErrorMessage('Please open a workspace first.');
        return undefined;
    }

    const rootUri = workspaceFolders[0].uri;

    const folders = await vscode.window.showOpenDialog({
        canSelectFiles: false,
        canSelectFolders: true,
        canSelectMany: false,
        defaultUri: rootUri,
        openLabel: 'Select Target Directory',
    });
    return folders?.[0];
}

/**
 * 显示脚手架选择面板并创建文件
 */
export async function createScaffold(): Promise<void> {
    const config = getConfig();
    const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
    
    if (!workspaceFolder) {
        vscode.window.showErrorMessage('Please open a workspace first.');
        return;
    }

    const scaffoldNames = Object.keys(config.scaffolds);

    if (scaffoldNames.length === 0) {
        vscode.window.showWarningMessage('No scaffolds available.');
        return;
    }

    // 显示快速选择面板
    const items = scaffoldNames.map(name => ({
        label: name,
        description: config.scaffolds[name].description,
    }));

    const selected = await vscode.window.showQuickPick(items, {
        placeHolder: 'Select a scaffold to create',
    });

    if (!selected) {return;}

    await createScaffoldFiles(selected.label, workspaceFolder.uri, config.scaffolds[selected.label], config);
}

/**
 * 创建脚手架文件（支持嵌套目录，支持变量替换）
 * 使用 VSCode 文件系统 API，支持远程文件系统（SSH, WSL, Containers）
 */
export async function createScaffoldFiles(
    scaffoldName: string,
    workspaceRoot: vscode.Uri,
    scaffold: ScaffoldConfig,
    config: PluginConfig
): Promise<void> {
    const createdFiles: string[] = [];
    const skippedFiles: string[] = [];
    const now = new Date();
    
    // 收集所有文件中的变量，一次性提示用户输入
    const allVariables = new Set<string>();
    for (const content of Object.values(scaffold.files)) {
        const vars = getRequiredVariables(content, config);
        vars.forEach(v => allVariables.add(v));
    }
    
    // 让用户输入变量值
    const userValues: Record<string, string> = { ...config.constants };
    for (const varName of allVariables) {
        const value = await vscode.window.showInputBox({
            prompt: `Enter value for "${varName}"`,
            placeHolder: varName,
        });
        if (value === undefined) {
            return; // 用户取消
        }
        userValues[varName] = value;
    }

    // 文本编码器（UTF-8）
    const encoder = new TextEncoder();

    for (const [filepath, content] of Object.entries(scaffold.files)) {
        // 替换文件路径中的变量
        const renderedPath = renderTemplate(filepath, userValues, { filename: '', time: now });
        const fileUri = vscode.Uri.joinPath(workspaceRoot, renderedPath);

        // 替换文件内容中的变量
        const renderedContent = renderTemplate(content, userValues, { filename: '', time: now });

        // 检查文件是否已存在
        let fileExists = false;
        try {
            await vscode.workspace.fs.stat(fileUri);
            fileExists = true;
        } catch {
            // 文件不存在，继续创建
        }

        if (fileExists) {
            const overwrite = await vscode.window.showWarningMessage(
                `${renderedPath} already exists. Overwrite?`,
                'Yes',
                'No'
            );
            if (overwrite !== 'Yes') {
                skippedFiles.push(renderedPath);
                continue;
            }
        }

        try {
            // 确保目录存在
            const dirUri = vscode.Uri.joinPath(fileUri, '..');
            try {
                await vscode.workspace.fs.stat(dirUri);
            } catch {
                // 目录不存在，创建它
                await vscode.workspace.fs.createDirectory(dirUri);
            }

            // 写入文件（使用 UTF-8 编码）
            const contentBytes = encoder.encode(renderedContent);
            await vscode.workspace.fs.writeFile(fileUri, contentBytes);
            createdFiles.push(renderedPath);
        } catch (err) {
            vscode.window.showErrorMessage(`Failed to create ${renderedPath}: ${err}`);
        }
    }

    // 显示结果
    if (createdFiles.length > 0) {
        vscode.window.showInformationMessage(
            `Scaffold "${scaffoldName}" created: ${createdFiles.join(', ')}`
        );
    }
    if (skippedFiles.length > 0) {
        vscode.window.showWarningMessage(
            `Skipped (already exist): ${skippedFiles.join(', ')}`
        );
    }
}
