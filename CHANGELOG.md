# Change Log

All notable changes to the "File Templates Pro" extension will be documented in this file.

Check [Keep a Changelog](http://keepachangelog.com/) for recommendations on how to structure this file.

## [1.0.1] - 2025-03-11

### Added
- Initial release of File Templates Pro
- File header auto-generation for new files based on glob patterns
- Project scaffolding system with customizable templates
- Built-in variables: `filename`, `year`, `month`, `day`, `hour`, `minute`, `second`, `weekday`
- User-defined constants support
- Template variable syntax: `{{var}}` and `{{var:default}}`
- Sidebar panel for managing templates, scaffolds, and constants
- Settings panel with full configuration UI
- Default C++ project scaffolds (basic and advanced)

### Features
- **File Templates**: Automatically insert file headers when creating new files
  - Supports glob patterns (e.g., `*.h`, `*.cpp`, `*.py`)
  - Supports regex patterns for advanced matching
  - Variable substitution with user input prompts

- **Project Scaffolds**: Generate complete project structures
  - Nested directory support (e.g., `src/utils/helper.h`)
  - Overwrite protection with user confirmation
  - Built-in C++ scaffolds with CMake, Makefile, clang-format

- **User Constants**: Define reusable values across templates
  - Example: `{ "user": "your-name", "company": "MyCorp" }`

### Supported Languages (Default Templates)
- C/C++ (`.h`, `.hpp`, `.cpp`, `.c`)
- Python (`.py`)
- JavaScript (`.js`)
- TypeScript (`.ts`)
- Java (`.java`)
- Go (`.go`)
- Rust (`.rs`)
- Shell (`.sh`)
