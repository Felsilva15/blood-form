# Blood source highlighting

Use the Chrome extension to read Blood on GitHub, or open the offline viewer to browse a commit and jump between symbols. Both use the same local tokenizer and keep the original text. Neither runs Blood code or changes how GitHub counts languages.

## GitHub in Chrome

1. Open `chrome://extensions` and enable **Developer mode**.
2. Choose **Load unpacked** and select the [github](github/) folder containing `manifest.json`.
3. Reload the [mouse controls diff](https://github.com/Felsilva15/blood-form/commit/a4faa791db9a8fb7b41f01ec86b61e49ea248277) and scroll to `ui/commands.blood`. Look for purple functions, teal types, and blue fields in the dark theme.

Keep the folder in place while the extension is installed. After an update, click **Reload** on the extension card and refresh GitHub. See [Chrome’s instructions for loading unpacked extensions](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked).

The content script runs on `github.com`, including private repository pages you can open. It reads visible Blood code and paints ranges with the CSS Custom Highlight API. It makes no network requests and stores no code. GitHub retains control of copying, inline changes and review comments. GitHub markup changes may require selector updates. A diff that starts inside a multiline string may need more context for the right color.

## Offline review

From a checkout with Git and Node.js 24 or later, run any one of these commands.

| Command | View |
| --- | --- |
| `pnpm blood:review` | Latest commit against its first parent |
| `pnpm blood:review a4faa79` | The mouse controls commit |
| `pnpm blood:review --worktree` | Tracked changes on disk against HEAD, including staged edits |

Open `tools/blood-syntax/dist/BloodReview.html`. You can also run `node tools/blood-syntax/review.mjs HEAD --out review.html` without installing project dependencies. Run the command again to refresh a snapshot. The HTML contains the revision’s Blood source and the previous versions of changed files. Treat it like a copy of the source if you share it.

- Use **Split**, **Unified** or **Source**. The arrow buttons move between changes. Renames appear as a deletion and an addition.
- Press **/** to filter files, **Enter** to open the first match and **Esc** to clear the filter. Click a symbol to jump to its declaration.
- Drop local `.blood` files onto the page or choose **Open files**. These files stay in the tab until reload. Untracked files are never bundled by the command.
- **Copy source** copies the complete text without line numbers, diff markers or color markup. For a deletion it copies the old source.

The tokenizer recognizes annotations, methods, primitive and named types, fields, operators, numeric suffixes, line comments, raw strings and nested string interpolation. It uses spelling and context for names. It does not resolve references, change whitespace or check types.

## VS Code

The [VS Code guide](vscode/) describes how to build and install the official Blood 0.0.25 TextMate grammar for source files and editor diffs.

## Tests

Run `node --test tools/blood-syntax/tests/*.test.mjs` after `pnpm install --frozen-lockfile` with Chrome available. The tests check the tokenizer against the kernel and workbench sources, exercise GitHub markup offline and build a review from a temporary Git repository. The VSIX packaging script tests the upstream grammar separately.
