import * as vscode from 'vscode';
import { getConfig, matchTemplate, renderTemplate, getRequiredVariables } from './config';
import { getFilename } from './utils';

/**
 * 为新文件添加文件头
 */
export async function addFileHeader(uri: vscode.Uri): Promise<void> {
    const document = await vscode.workspace.openTextDocument(uri);

    if (document.uri.scheme !== 'file') {
        return;
    }

    if (document.getText().trim().length > 0) {
        return;
    }

    const config = getConfig();
    const filename = getFilename(uri.fsPath);
    const template = matchTemplate(filename, config);

    if (!template) {
        return;
    }

    // 收集需要用户输入的变量
    const requiredVars = getRequiredVariables(template, config);
    const userValues: Record<string, string> = { ...config.constants };

    // 让用户输入未定义的变量
    for (const varName of requiredVars) {
        const value = await vscode.window.showInputBox({
            prompt: `Enter value for "${varName}"`,
            placeHolder: varName,
        });
        if (value === undefined) {
            return; // 用户取消
        }
        userValues[varName] = value;
    }

    const header = renderTemplate(template, userValues, { filename, time: new Date() });

    const edit = new vscode.WorkspaceEdit();
    edit.insert(uri, new vscode.Position(0, 0), header);
    await vscode.workspace.applyEdit(edit);
}
