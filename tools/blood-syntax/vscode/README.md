# Blood highlighting in VS Code

To color `.blood` files and source control diffs in VS Code, install the [Blood editor extension from v0.0.25](https://github.com/anomalyco/blood/tree/v0.0.25/editors/textmate). It uses the active editor theme and leaves the source text intact. It also provides bracket pairing, comment shortcuts and brace indentation.

Run these commands from the repository root on macOS or Linux with Node.js 24 or later, npm and curl.

```sh
sh tools/blood-syntax/vscode/package.sh /tmp/blood-syntax.vsix
code --install-extension /tmp/blood-syntax.vsix
```

Alternatively, choose **Extensions → … → Install from VSIX…** in VS Code and select the package. Open `ui/commands.blood` and check for **Blood** in the status bar. If the editor still shows **Plain Text**, click the language name and choose **Blood**.

The build fetches the upstream manifest, grammar, configuration, license and README at a pinned commit. It installs the build tools in a temporary directory and removes the directory on exit. Before packaging, `check.mjs` tests the TextMate scopes for viewport code, strings with interpolation, raw strings and attributes. It also checks for unclosed scopes across the kernel and workbench.

The VSIX contains no runtime JavaScript. It provides syntax highlighting in the editor only. It does not reformat files, run the compiler or affect github.com.

## File icon

Install the optional Blood File Icon alongside the grammar. Explorer and editor tabs show a crimson droplet for `.blood` files and a silver padlock with a droplet for `package.lock`. The **Blood Lockfile** language mode uses the same grammar as `package.blood` and applies to the exact filename `package.lock` in all workspaces.

```sh
sh tools/blood-syntax/vscode/package.sh --icon /tmp/blood-file-icon.vsix
code --install-extension /tmp/blood-file-icon.vsix
```

The icon uses VS Code's [language default icons](https://code.visualstudio.com/api/extension-guides/file-icon-theme#language-default-icons). Seti supports these by default. A theme with its own Blood icon can override it.
