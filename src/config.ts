import * as vscode from 'vscode';

const CONFIG_KEY = 'fileTemplatesPro';

// 用户自定义常量
export interface ConstantsConfig
{
    [key: string]: string;
}

// 文件模板配置：支持字符串或字符串数组
export type TemplateValue = string | string[];
export interface FileTemplatesConfig
{
    [pattern: string]: TemplateValue;
}

// 脚手架文件配置（支持路径，如 "src/utils/helper.h"）
export interface ScaffoldFilesConfig
{
    [filepath: string]: string;
}

// 脚手架配置
export interface ScaffoldConfig
{
    description: string;
    files: ScaffoldFilesConfig;
}

// 插件配置
export interface PluginConfig
{
    constants: ConstantsConfig;
    fileTemplates: FileTemplatesConfig;
    scaffolds: Record<string, ScaffoldConfig>;
}

// 内置常量（自动提供）- 使用 Set 实现 O(1) 查找
const BUILTIN_CONSTANTS = new Set([
    'filename',   // 文件名
    'year',       // 年
    'month',      // 月 (01-12)
    'day',        // 日 (01-31)
    'hour',       // 时 (00-23)
    'minute',     // 分 (00-59)
    'second',     // 秒 (00-59)
    'weekday',    // 星期 (1-7, 星期一=1)
]);

// 预编译正则表达式 - 避免重复创建
const VARIABLE_REGEX = /\{\{(\w+)(?::([^}]*))?\}\}/g;

// 模板变量缓存 - 避免重复解析同一模板
const variableCache = new Map<string, string[]>();

// Glob 模式正则缓存 - 避免重复编译
const globCache = new Map<string, RegExp>();

// 默认文件模板
const DEFAULT_FILE_TEMPLATES: FileTemplatesConfig = {
    '*.hpp': [
        '// Created by {{user}} on {{year}}-{{month}}-{{day}} {{hour}}:{{minute}}:{{second}} {{weekday}}',
        '#pragma once',
        '',
    ],
    '*.cpp': [
        '// Created by {{user}} on {{year}}-{{month}}-{{day}} {{hour}}:{{minute}}:{{second}} {{weekday}}',
        '',
    ],
    '*.py': [
        '# Created by {{user}} on {{year}}-{{month}}-{{day}} {{hour}}:{{minute}}:{{second}} {{weekday}}',
        '',
    ],
    '*.js': [
        '// Created by {{user}} on {{year}}-{{month}}-{{day}} {{hour}}:{{minute}}:{{second}} {{weekday}}',
        '',
    ],
    '*.ts': [
        '// Created by {{user}} on {{year}}-{{month}}-{{day}} {{hour}}:{{minute}}:{{second}} {{weekday}}',
        '',
    ],
};

// 默认脚手架模板
const DEFAULT_SCAFFOLDS: Record<string, ScaffoldConfig> = {
    'js-project': {
        description: 'Modern Node.js project with ES modules',
        files: {
            'package.json': `{
  "name": "{{projectName}}",
  "version": "1.0.0",
  "type": "module",
  "description": "{{description}}",
  "main": "src/index.js",
  "scripts": {
    "start": "node src/index.js",
    "dev": "node --watch src/index.js",
    "test": "node --test"
  },
  "keywords": [],
  "author": "{{user}}",
  "license": "MIT"
}
`,
            'src/index.js': `// {{projectName}} - {{description}}
// Created by {{user}} on {{year}}-{{month}}-{{day}} {{hour}}:{{minute}}:{{second}} {{weekday}}

console.log('Hello, {{projectName}}!');
`,
            '.gitignore': `node_modules/
dist/
*.log
.env
.DS_Store
`,
            'README.md': `# {{projectName}}

{{description}}

## Usage

\`\`\`bash
npm start
\`\`\`

## Development

\`\`\`bash
npm run dev
\`\`\`
`,
        },
    },
    'cpp-project': {
        description: 'Modern C++20 project with CMake and clangd',
        files: {
            'CMakeLists.txt': `cmake_minimum_required(VERSION 3.20)
project({{projectName}} VERSION 1.0.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)

add_executable({{projectName}} src/main.cpp)

target_compile_options({{projectName}} PRIVATE
    $<$<CONFIG:Debug>:-g -Wall -Wextra -Wpedantic>
    $<$<CONFIG:Release>:-O3>
)
`,
            'src/main.cpp': `// {{projectName}}
// Created by {{user}} on {{year}}-{{month}}-{{day}} {{hour}}:{{minute}}:{{second}} {{weekday}}

#include <iostream>
#include <format>

int main() {
    std::cout << std::format("Hello, {}!\\n", "{{projectName}}");
    return 0;
}
`,
            '.clang-format': `BasedOnStyle: Google
IndentWidth: 4
TabWidth: 4
UseTab: Never
ColumnLimit: 100
AllowShortFunctionsOnASingleLine: Empty
BreakBeforeBraces: Attach
`,
            '.clangd': `Diagnostics:
  ClangTidy:
    Add: [modern*, performance*, readability*]
InlayHints:
  Designators: Yes
  ParameterNames: Yes
  DeducedTypes: Yes
`,
            '.gitignore': `build/
cmake-build-*/
*.o
*.out
.DS_Store
`,
            'README.md': `# {{projectName}}

{{description}}

## Build

\`\`\`bash
cmake -B build
cmake --build build
\`\`\`

## Run

\`\`\`bash
./build/{{projectName}}
\`\`\`
`,
        },
    },
    'py-project': {
        description: 'Modern Python project with pyproject.toml',
        files: {
            'pyproject.toml': `[build-system]
requires = ["setuptools>=61.0"]
build-backend = "setuptools.build_meta"

[project]
name = "{{projectName}}"
version = "1.0.0"
description = "{{description}}"
readme = "README.md"
requires-python = ">=3.10"
authors = [{name = "{{user}}"}]

[project.scripts]
{{projectName}} = "{{packageName}}.main:main"

[project.optional-dependencies]
dev = ["pytest>=7.0", "ruff>=0.1.0"]
`,
            'src/{{packageName}}/__init__.py': `"""{{projectName}} - {{description}}"""

__version__ = "1.0.0"
`,
            'src/{{packageName}}/main.py': `"""Main module for {{projectName}}."""

def main() -> None:
    """Entry point for the application."""
    print("Hello, {{projectName}}!")

if __name__ == "__main__":
    main()
`,
            'tests/__init__.py': '',
            'tests/test_main.py': `"""Tests for main module."""

from {{packageName}}.main import main


def test_main(capsys):
    """Test main function output."""
    main()
    captured = capsys.readouterr()
    assert "{{projectName}}" in captured.out
`,
            '.gitignore': `__pycache__/
*.py[cod]
.venv/
venv/
dist/
*.egg-info/
.pytest_cache/
.ruff_cache/
.DS_Store
`,
            'README.md': `# {{projectName}}

{{description}}

## Installation

\`\`\`bash
pip install -e .
\`\`\`

## Usage

\`\`\`bash
{{projectName}}
\`\`\`

## Development

\`\`\`bash
pip install -e ".[dev]"
pytest
\`\`\`
`,
        },
    },
};

/**
 * 将模板值转换为字符串
 */
function normalizeTemplate(value: TemplateValue): string
{
    if (Array.isArray(value))
    {
        return value.join('\n');
    }
    return value;
}

/**
 * 获取配置（仅用户配置，不合并默认值）
 */
export function getConfig(): PluginConfig
{
    const config = vscode.workspace.getConfiguration(CONFIG_KEY);
    const rawTemplates = config.get<FileTemplatesConfig>('fileTemplates') || {};

    // 规范化所有模板为字符串
    const fileTemplates: FileTemplatesConfig = {};
    for (const [pattern, value] of Object.entries(rawTemplates))
    {
        fileTemplates[pattern] = normalizeTemplate(value);
    }

    return {
        constants: config.get<ConstantsConfig>('constants') || {},
        fileTemplates: fileTemplates,
        scaffolds: config.get<Record<string, ScaffoldConfig>>('scaffolds') || {},
    };
}

/**
 * 恢复默认配置（用户手动触发）
 */
export async function restoreDefaultConfig(): Promise<void>
{
    const config = vscode.workspace.getConfiguration(CONFIG_KEY);

    // 直接写入默认模板和脚手架
    await config.update('fileTemplates', DEFAULT_FILE_TEMPLATES, vscode.ConfigurationTarget.Global);
    await config.update('scaffolds', DEFAULT_SCAFFOLDS, vscode.ConfigurationTarget.Global);
}

/**
 * 生成默认文件模板
 */
export async function generateDefaultTemplates(): Promise<void>
{
    const config = vscode.workspace.getConfiguration(CONFIG_KEY);
    await config.update('fileTemplates', DEFAULT_FILE_TEMPLATES, vscode.ConfigurationTarget.Global);
}

/**
 * 生成默认脚手架
 */
export async function generateDefaultScaffolds(): Promise<void>
{
    const config = vscode.workspace.getConfiguration(CONFIG_KEY);
    await config.update('scaffolds', DEFAULT_SCAFFOLDS, vscode.ConfigurationTarget.Global);
}

/**
 * 将 glob 模式转换为正则表达式
 */
function globToRegex(pattern: string): RegExp
{
    // 检查缓存
    const cached = globCache.get(pattern);
    if (cached !== undefined) {
        return cached;
    }

    const regexStr = pattern
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*')
        .replace(/\?/g, '.');
    const regex = new RegExp(`^${regexStr}$`, 'i');

    // 存入缓存
    globCache.set(pattern, regex);
    return regex;
}

/**
 * 根据文件名匹配模板
 */
export function matchTemplate(filename: string, config: PluginConfig): string | null
{
    for (const [pattern, template] of Object.entries(config.fileTemplates))
    {
        try
        {
            const regex = globToRegex(pattern);
            if (regex.test(filename))
            {
                return normalizeTemplate(template);
            }
        } catch
        {
            try
            {
                if (new RegExp(pattern, 'i').test(filename))
                {
                    return normalizeTemplate(template);
                }
            } catch
            {
                // 忽略无效模式
            }
        }
    }
    return null;
}

/**
 * 从模板中提取所有变量名（不含默认值部分）
 * 支持 {{var}} 和 {{var:default}} 语法
 * 使用缓存避免重复解析
 */
export function extractVariables(template: string): string[]
{
    // 检查缓存
    const cached = variableCache.get(template);
    if (cached !== undefined) {
        return cached;
    }

    const vars: string[] = [];
    let match;
    // 重置正则的 lastIndex（因为全局正则会保留状态）
    VARIABLE_REGEX.lastIndex = 0;
    while ((match = VARIABLE_REGEX.exec(template)) !== null)
    {
        if (!vars.includes(match[1]))
        {
            vars.push(match[1]);
        }
    }

    // 存入缓存
    variableCache.set(template, vars);
    return vars;
}

/**
 * 检查是否为内置常量
 */
export function isBuiltinConstant(name: string): boolean
{
    return BUILTIN_CONSTANTS.has(name);
}

/**
 * 获取内置常量的值
 */
export function getBuiltinValue(name: string, context: { filename: string; time: Date }): string
{
    const { filename, time } = context;
    switch (name)
    {
        case 'filename':
            return filename;
        case 'year':
            return time.getFullYear().toString();
        case 'month':
            return (time.getMonth() + 1).toString().padStart(2, '0');
        case 'day':
            return time.getDate().toString().padStart(2, '0');
        case 'hour':
            return time.getHours().toString().padStart(2, '0');
        case 'minute':
            return time.getMinutes().toString().padStart(2, '0');
        case 'second':
            return time.getSeconds().toString().padStart(2, '0');
        case 'weekday': {
            const day = time.getDay();
            return day === 0 ? '7' : day.toString(); // 星期日=7
        }
        default:
            return '';
    }
}

/**
 * 获取需要用户输入的变量
 * 使用 Set 优化查找性能
 */
export function getRequiredVariables(template: string, config: PluginConfig): string[]
{
    const allVars = extractVariables(template);
    // 将用户常量转换为 Set 以提高查找性能
    const userConstants = new Set(Object.keys(config.constants));
    return allVars.filter(v => !BUILTIN_CONSTANTS.has(v) && !userConstants.has(v));
}

/**
 * 渲染模板
 * 支持 {{var}} 和 {{var:default}} 语法
 * 单次遍历优化，使用预编译正则
 */
export function renderTemplate(
    template: string,
    values: Record<string, string>,
    context: { filename: string; time: Date }
): string
{
    return template.replace(VARIABLE_REGEX, (_, key, defaultVal) => {
        // 优先使用传入的值
        if (values[key] !== undefined) {
            return values[key];
        }
        // 检查内置常量
        if (isBuiltinConstant(key)) {
            return getBuiltinValue(key, context);
        }
        // 使用默认值或空字符串
        return defaultVal !== undefined ? defaultVal : '';
    });
}
