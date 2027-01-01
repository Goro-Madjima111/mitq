// Editor support for MITQ modules. After `name.` the editor offers the
// functions declared in the imported module: a file next to the script first,
// then the installed package in MITQ_HOME. Ctrl+click on a function opens its
// declaration, in the module file or in the current one. The helpers below
// avoid the vscode API so they can be checked with plain Node.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const WEBVIEW = [
  { name: 'html', params: ['title', 'html', 'width', 'height'] },
  { name: 'file', params: ['title', 'path', 'width', 'height'] },
  { name: 'url', params: ['title', 'url', 'width', 'height'] },
  { name: 'bind', params: ['name', 'handler'] },
  { name: 'emit', params: ['event', 'value'] }
];

// Replaces comments and string contents with spaces, keeping every offset.
function codeOnly(source) {
  const out = [];
  const blank = (from, to) => {
    for (let k = from; k < to; k++) out.push(source[k] === '\n' ? '\n' : ' ');
  };
  let i = 0;
  while (i < source.length) {
    const c = source[i], next = source[i + 1];
    if (c === '/' && next === '/') {
      let j = i;
      while (j < source.length && source[j] !== '\n') j++;
      blank(i, j);
      i = j;
    } else if (c === '/' && next === '*') {
      const close = source.indexOf('*/', i + 2);
      const j = close < 0 ? source.length : close + 2;
      blank(i, j);
      i = j;
    } else if (c === '"') {
      let j = i + 1;
      while (j < source.length && source[j] !== '"' && source[j] !== '\n') {
        if (source[j] === '\\') j++;
        j++;
      }
      const end = j < source.length && source[j] === '"' ? j + 1 : j;
      blank(i, end);
      i = end;
    } else {
      out.push(c);
      i++;
    }
  }
  return out.join('');
}

// Names imported at the top level, as the interpreter requires.
function importedModules(source) {
  const names = new Set();
  let depth = 0;
  for (const m of codeOnly(source).matchAll(/[{}]|\bimport\s+([a-z_][a-z_0-9]*)\b/g)) {
    if (m[0] === '{') depth++;
    else if (m[0] === '}') depth = Math.max(0, depth - 1);
    else if (depth === 0) names.add(m[1]);
  }
  return names;
}

// A module exports named declarations only. For a local lookup, also
// include assignments visible in the current function or at top level.
function declarationsAt(source, offset) {
  const code = codeOnly(source);
  const functions = [];
  const assignments = [];
  const scopes = [];
  const pattern = /(?:\bfn\s+([\p{L}_][\p{L}\p{Nd}_]*)|([\p{L}_][\p{L}\p{Nd}_]*)\s*=\s*fn|\bfn)\s*\(/gu;
  for (const m of code.matchAll(pattern)) {
    if (offset === undefined && !m[1]) continue;
    const params = [];
    let start = m.index + m[0].length, depth = 0;
    for (let i = start; i < code.length; i++) {
      const c = code[i];
      if (depth === 0 && (c === ',' || c === ')')) {
        const field = code.slice(start, i);
        const name = field.match(/^\s*([\p{L}_][\p{L}\p{Nd}_]*)/u);
        if (name) {
          const eq = field.indexOf('=');
          const value = eq < 0 ? '' : ' = ' + source.slice(start + eq + 1, i).trim();
          params.push(name[1] + value);
        }
        if (c === ')') {
          if (m[1]) functions.push({name:m[1], params, at:m.index + m[0].indexOf(m[1], 2)});
          if (m[2] && m.index <= offset) assignments.push({name:m[2], params, at:m.index});
          if (offset !== undefined) {
            const brace = code.slice(i + 1).match(/^\s*\{/);
            if (brace) scopes.push({start:m.index + m[0].length, body:i + brace[0].length});
          }
          break;
        }
        start = i + 1;
      } else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) depth--;
    }
  }
  if (!assignments.length) return functions;
  // A default like "handler = fn(x) {...}" is a parameter, not a binding.
  // The nearest function body determines scope, even inside loops.
  const bodies = new Set(scopes.map(s => s.body));
  const stack = [];
  const positions = new Set(assignments.map(a => a.at));
  const owners = new Map();
  for (let i = 0; i <= offset; i++) {
    if (bodies.has(i)) stack.push(i);
    else if (code[i] === '{') stack.push(stack[stack.length - 1]);
    else if (code[i] === '}') stack.pop();
    if (i === offset || positions.has(i)) {
      owners.set(i, stack[stack.length - 1]);
    }
  }
  const visible = assignments.reverse().filter(a =>
    !scopes.some(s => s.start <= a.at && a.at < s.body) &&
    (owners.get(a.at) === undefined || owners.get(a.at) === owners.get(offset)));
  return [...visible, ...functions];
}

function moduleFunctions(source) {
  return declarationsAt(source).map(({name,params}) => ({name,params}));
}

// Track the active argument of the innermost call at the cursor.
function callAt(source, offset) {
  const code = codeOnly(source.slice(0, offset));
  const stack = [];
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if ('([{'.includes(c)) stack.push({ at: i, index: 0 });
    else if (')]}'.includes(c)) stack.pop();
    else if (c === ',' && stack.length) stack[stack.length - 1].index++;
  }
  for (const {at, index} of stack.reverse()) {
    if (code[at] !== '(') continue;
    const before = code.slice(0, at);
    const m = before.match(/(?:([a-z_][a-z_0-9]*)\s*\.\s*)?([\p{L}_][\p{L}\p{Nd}_]*)\s*$/u);
    if (!m) continue;
    if (m[2] === 'fn' || /\bfn\s+$/.test(before.slice(0, m.index))) return undefined;
    return { module: m[1], name: m[2], index };
  }
  return undefined;
}

function isFile(file) {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

// The local file wins over the installed package; webview is always native.
function moduleFile(name, scriptDir) {
  if (name !== 'webview' && scriptDir) {
    const local = path.join(scriptDir, name + '.mtq');
    if (isFile(local)) return local;
  }
  const home = process.env.MITQ_HOME || path.join(os.homedir(), '.mitq');
  const installed = path.join(home, name + '.mtq');
  return isFile(installed) ? installed : null;
}

function snippet(name, params) {
  const args = params.filter(p => !p.includes('=')).map((p, i) => '${' + (i + 1) + ':' + p + '}').join(', ');
  return name + '(' + args + ')$0';
}

function definitionPosition(source, name, cursor) {
  for (const item of declarationsAt(source, cursor)) {
    if (item.name !== name) continue;
    const offset = item.at;
    const before = source.slice(0, offset);
    return {
      line: before.split('\n').length - 1,
      character: offset - (before.lastIndexOf('\n') + 1)
    };
  }
  return null;
}

function activate(context) {
  const vscode = require('vscode');
  function declarations(document, name, position) {
    if (!name) return { functions: declarationsAt(document.getText(), document.offsetAt(position)) };
    if (!importedModules(document.getText()).has(name)) return undefined;
    if (name === 'webview') return { functions: WEBVIEW, origin: 'webview 1.0.0' };
    const dir = document.uri.scheme === 'file' ? path.dirname(document.uri.fsPath) : null;
    const file = moduleFile(name, dir);
    if (!file) return undefined;
    try {
      return { functions: moduleFunctions(fs.readFileSync(file, 'utf8')), origin: path.basename(file) };
    } catch {
      return undefined;
    }
  }
  const signatures = {
    provideSignatureHelp(document, position) {
      const call = callAt(document.getText(), document.offsetAt(position));
      if (!call) return undefined;
      const decls = declarations(document, call.module, position);
      const f = decls && decls.functions.find(item => item.name === call.name);
      if (!f) return undefined;
      const info = new vscode.SignatureInformation(f.name + '(' + f.params.join(', ') + ')');
      let offset = f.name.length + 1;
      info.parameters = f.params.map(p => {
        const range = [offset, offset + p.length];
        offset += p.length + 2;
        return new vscode.ParameterInformation(range);
      });
      const help = new vscode.SignatureHelp();
      help.signatures = [info];
      help.activeSignature = 0;
      help.activeParameter = Math.max(0, Math.min(call.index, f.params.length - 1));
      return help;
    }
  };
  const provider = {
    provideCompletionItems(document, position) {
      const before = document
        .lineAt(position.line)
        .text.slice(0, position.character);
      const member = /(?:^|[^\p{L}\p{Nd}_])([\p{L}_][\p{L}\p{Nd}_]*)\s*\.\s*[\p{L}\p{Nd}_]*$/u.exec(before);
      if (!member) return undefined;
      const decls = declarations(document, member[1]);
      if (!decls) return undefined;
      const {functions, origin} = decls;
      return functions.map(f => {
        const item = new vscode.CompletionItem(
          f.name,
          vscode.CompletionItemKind.Function
        );
        item.detail = f.name + '(' + f.params.join(', ') + ') — ' + origin;
        item.insertText = new vscode.SnippetString(snippet(f.name, f.params));
        return item;
      });
    }
  };
  // Ctrl+click: `module.func` opens the module file, a plain name stays here.
  const definitions = {
    provideDefinition(document, position) {
      const word = document.getWordRangeAtPosition(position, /[\p{L}\p{Nd}_]+/u);
      if (!word) return undefined;
      const name = document.getText(word);
      const before = document
        .lineAt(position.line)
        .text.slice(0, word.start.character);
      const member = /(?:^|[^\p{L}\p{Nd}_])([\p{L}_][\p{L}\p{Nd}_]*)\s*\.\s*$/u.exec(before);
      let source, uri;
      if (member) {
        const moduleName = member[1];
        if (moduleName === 'webview') return undefined;
        if (!importedModules(document.getText()).has(moduleName)) return undefined;
        const dir = document.uri.scheme === 'file'
          ? path.dirname(document.uri.fsPath)
          : null;
        const file = moduleFile(moduleName, dir);
        if (!file) return undefined;
        try {
          source = fs.readFileSync(file, 'utf8');
        } catch {
          return undefined;
        }
        uri = vscode.Uri.file(file);
      } else {
        source = document.getText();
        uri = document.uri;
      }
      const at = definitionPosition(source, name, member ? undefined : document.offsetAt(position));
      if (!at) return undefined;
      return new vscode.Location(uri, new vscode.Position(at.line, at.character));
    }
  };
  context.subscriptions.push(
    vscode.languages.registerSignatureHelpProvider({ language: 'mitq' }, signatures, '(', ',')
  );
  context.subscriptions.push(
    vscode.languages.registerCompletionItemProvider(
      { language: 'mitq' },
      provider,
      '.'
    )
  );
  context.subscriptions.push(
    vscode.languages.registerDefinitionProvider({ language: 'mitq' }, definitions)
  );
}

function deactivate() {}

module.exports = {
  activate,
  deactivate,
  codeOnly,
  importedModules,
  declarationsAt,
  moduleFunctions,
  callAt,
  moduleFile,
  snippet,
  definitionPosition
};
