// Editor support for MITQ modules. After `name.` the editor offers the
// functions declared in the imported module: a file next to the script first,
// then the installed package in MITQ_HOME. Ctrl+click on a function opens its
// declaration, in the module file or in the current one. The helpers below
// avoid the vscode API so they can be checked with plain Node.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const TYPES = ['number','string','boolean','array','dictionary','function','null','any'];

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

function recordDeclarations(source) {
  const code = codeOnly(source);
  const records = [];
  for (const match of code.matchAll(/\brecord\s+([\p{L}_][\p{L}\p{Nd}_]*)\s*\{([^{}]*)\}/gu)) {
    const start = match.index + match[0].indexOf('{') + 1;
    const fields = [];
    for (const field of match[2].matchAll(/([\p{L}_][\p{L}\p{Nd}_]*)\s*:\s*((?:[a-z_][a-z_0-9]*\s*\.\s*)?[\p{L}_][\p{L}\p{Nd}_]*\s*\??)/gu)) {
      fields.push({name:field[1],type:field[2].replace(/\s/g,''),at:start+field.index});
    }
    records.push({name:match[1],fields,at:match.index+match[0].indexOf(match[1],6)});
  }
  return records;
}

function variantDeclarations(source) {
  const code = codeOnly(source);
  const variants = [];
  for (const type of code.matchAll(/\bvariant\s+([\p{L}_][\p{L}\p{Nd}_]*)\s*\{([^{}]*)\}/gu)) {
    const start = type.index + type[0].indexOf('{') + 1;
    const cases = [];
    for (const item of type[2].matchAll(/([\p{L}_][\p{L}\p{Nd}_]*)(?:\s*\(([^()]*)\))?/gu)) {
      const params = (item[2] || '').split(',').map(p=>p.trim()).filter(Boolean).map((p,i)=>{
        const parts = p.split(':');
        const name = parts.length > 1 ? parts[0].trim() : 'value' + (i+1);
        return name + ': ' + parts[parts.length-1].replace(/\s/g,'');
      });
      cases.push({name:item[1], params, returnType:type[1], at:start+item.index});
    }
    variants.push({name:type[1],cases,at:type.index+type[0].indexOf(type[1],7)});
  }
  return variants;
}

function variantMembers(source, path, loadModule = () => undefined) {
  if (path.length !== 1 && path.length !== 2) return;
  const module = path.length === 2 ? loadModule(path[0]) : undefined;
  const types = path.length === 2 ? module?.variants : variantDeclarations(source);
  const variant = types?.find(v=>v.name === path[path.length-1]);
  if (variant) return {variant,module};
}

// A module exports named declarations only. For a local lookup, also
// include bindings on the lexical path from the file to the cursor.
function bindingsAt(source, offset) {
  const code = codeOnly(source);
  const functions = [];
  const closures = new Map();
  const scopes = [];
  const pattern = /\bfn\b\s*(?:([\p{L}_][\p{L}\p{Nd}_]*)\s*)?\(/gu;
  for (const m of code.matchAll(pattern)) {
    if (offset === undefined && !m[1]) continue;
    const params = [], parameters = [];
    let start = m.index + m[0].length, depth = 0;
    for (let i = start; i < code.length; i++) {
      const c = code[i];
      if (depth === 0 && (c === ',' || c === ')')) {
        const field = code.slice(start, i);
        const name = field.match(/^\s*([\p{L}_][\p{L}\p{Nd}_]*)(?:\s*:\s*((?:[a-z_][a-z_0-9]*\.)?[\p{L}_][\p{L}\p{Nd}_]*)\s*(\?)?)?/u);
        if (name) {
          parameters.push({name:name[1], at:start + name[0].indexOf(name[1]), valueType:name[2]});
          const eq = field.indexOf('=');
          const value = eq < 0 ? '' : ' = ' + source.slice(start + eq + 1, i).trim();
          const annotation = name[2] ? ': ' + name[2] + (name[3] || '') : '';
          params.push(name[1] + annotation + value);
        }
        if (c === ')') {
          const tail = code.slice(i + 1);
          const result = tail.match(/^\s*:\s*((?:[a-z_][a-z_0-9]*\.)?[\p{L}_][\p{L}\p{Nd}_]*)\s*(\?)?/u);
          const signature = {params};
          if (result) signature.returnType = result[1] + (result[2] || '');
          if (m[1]) functions.push({name:m[1], ...signature, at:m.index + m[0].indexOf(m[1], 2)});
          if (!m[1]) closures.set(m.index, signature);
          if (offset !== undefined) {
            const suffix = result ? result[0].length : 0;
            const brace = tail.slice(suffix).match(/^\s*\{/);
            if (brace) scopes.push({name:m[1], start:m.index + m[0].length, body:i + suffix + brace[0].length, parameters});
          }
          break;
        }
        start = i + 1;
      } else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) depth--;
    }
  }
  if (offset === undefined) return functions;

  // Build the lexical path at the cursor. Braces in strings/comments
  // are already masked. A block or dictionary does not create a scope.
  const bodies = new Map(scopes.map(s => [s.body,s]));
  const owners = new Map(), stack = [];
  const factories = new Map();
  let owner, cursor;
  const names = /(?<![.\p{L}\p{Nd}_])([\p{L}_][\p{L}\p{Nd}_]*)\s*=(?![=>])\s*|\bfor\s+([\p{L}_][\p{L}\p{Nd}_]*)\s+in\b/gu;
  const assignments = [...code.matchAll(names)];
  const positions = new Set(assignments.map(a => a.index));
  for (let i = 0; i <= code.length; i++) {
    if (positions.has(i)) owners.set(i,owner);
    if (i === offset) cursor = owner;
    if (code[i] === '{') {
      stack.push(owner);
      const scope = bodies.get(i);
      if (scope) {
        scope.parent = owner;
        owner = scope;
      }
    } else if (code[i] === '}') owner = stack.pop();
    // Infer signatures only for a direct, unambiguous "return fn(...)".
    if (owner?.name && code.startsWith('return',i) && !/[\p{L}\p{Nd}_]/u.test(code[i-1] || '')) {
      const keyword = /^return\b\s*/.exec(code.slice(i));
      if (keyword) factories.set(owner.name, factories.has(owner.name) ? undefined : closures.get(i + keyword[0].length));
    }
  }
  const visible = new Map(functions.map(f => [f.name,f]));
  const path = [undefined];
  for (let s = cursor; s; s = s.parent) path.splice(1,0,s);
  for (const scope of path) {
    for (const param of scope?.parameters || []) visible.set(param.name,param);
    for (const a of assignments) {
      if (owners.get(a.index) !== scope || a.index > offset) continue;
      if (scopes.some(s => s.start <= a.index && a.index < s.body)) continue;
      const name = a[1] || a[2], rhs = a.index + a[0].length;
      const init = a[1] && /^((?:[a-z_][a-z_0-9]*\.)?[\p{L}_][\p{L}\p{Nd}_]*)\s*([({])/u.exec(code.slice(rhs));
      const factory = init?.[2] === '(' && init;
      const valueType = init?.[2] === '{' ? init[1] : factory ? visible.get(init[1])?.returnType : undefined;
      const signature = (a[1] ? closures.get(rhs) : undefined) ?? (factory ? factories.get(factory[1]) : undefined);
      const previous = visible.get(name);
      const at = !signature && previous && !previous.params ? previous.at : a.index + a[0].indexOf(name);
      visible.delete(name);
      visible.set(name,{name,...signature,at,valueType, factory:factory?.[1]});
    }
  }
  return [...visible.values()].reverse();
}

function declarationsAt(source, offset) {
  return bindingsAt(source,offset).filter(binding => binding.params);
}

function moduleFunctions(source) {
  return declarationsAt(source).map(({at,...fn}) => fn);
}

// Infer fields for explicit annotations, literals and declared factory results.
// Keep the declaring module with nested types so names from different files
// never accidentally resolve against the same local record.
function recordMembers(source, offset, path, loadModule = () => undefined) {
  const [base,...keys] = path;
  const binding = bindingsAt(source,offset).find(item=>item.name===base);
  let type = binding?.valueType, module;
  if (!type && binding?.factory?.includes('.')) {
    const [owner,fn] = binding.factory.split('.');
    module = loadModule(owner);
    type = module?.functions.find(f=>f.name===fn)?.returnType;
  }
  for (let i=0; type; i++) {
    type = type.replace(/\?$/,'');
    if (type.includes('.')) {
      const [owner,name] = type.split('.');
      module = loadModule(owner);
      if (!module) return;
      type = name;
    }
    const record = (module?.records || recordDeclarations(source)).find(r=>r.name===type);
    if (!record) return;
    if (i===keys.length) return {record,module};
    type = record.fields.find(f=>f.name===keys[i])?.type;
  }
}

function memberPath(before) {
  const m = /((?:[\p{L}_][\p{L}\p{Nd}_]*\s*\.\s*)+)[\p{L}\p{Nd}_]*$/u.exec(before);
  return m && m[1].replace(/\s/g,'').split('.').slice(0,-1);
}

function signatureLabel(f) {
  return f.name + '(' + f.params.join(', ') + ')' + (f.returnType ? ': ' + f.returnType : '');
}

// Restrict type completion to parameter and result annotations. A colon
// in a dictionary, comment or string must not trigger type suggestions.
function typePosition(source, offset) {
  const code = codeOnly(source.slice(0,offset));
  const colon = /:\s*[\p{L}\p{Nd}_]*$/u.exec(code);
  if (!colon) return false;
  const head = code.slice(0,colon.index).trimEnd();
  const result = head.endsWith(')');
  const stack = [];
  for (let i = 0; i < head.length - Number(result); i++) {
    const c = head[i];
    if ('([{'.includes(c)) stack.push({at:i,start:i+1});
    else if (')]}'.includes(c)) stack.pop();
    else if (c === ',' && stack.length) stack[stack.length-1].start = i+1;
  }
  const top = stack[stack.length-1];
  if (top && head[top.at] === '{' && /\brecord\s+[\p{L}_][\p{L}\p{Nd}_]*\s*$/u.test(head.slice(0,top.at))) {
    return /^\s*[\p{L}_][\p{L}\p{Nd}_]*$/u.test(head.slice(top.start));
  }
  if (!top || head[top.at] !== '(') return false;
  if (!result && !/^\s*[\p{L}_][\p{L}\p{Nd}_]*$/u.test(head.slice(top.start))) return false;
  const parent = stack[stack.length-2];
  if (!result && parent && head[parent.at]==='{' && /\bvariant\s+[\p{L}_][\p{L}\p{Nd}_]*\s*$/u.test(head.slice(0,parent.at))) return true;
  return /\bfn\b\s*(?:[\p{L}_][\p{L}\p{Nd}_]*\s*)?$/u.test(head.slice(0,top.at));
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
    const m = before.match(/(?:((?:[a-z_][a-z_0-9]*\s*\.\s*)?[\p{L}_][\p{L}\p{Nd}_]*)\s*\.\s*)?([\p{L}_][\p{L}\p{Nd}_]*)\s*$/u);
    if (!m) continue;
    if (m[2] === 'fn' || /\bfn\s+$/.test(before.slice(0, m.index))) return undefined;
    return { module: m[1]?.replace(/\s/g,''), name: m[2], index };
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
  const args = params.filter(p => !p.includes('=')).map((p, i) => '${' + (i + 1) + ':' + p.split(':')[0] + '}').join(', ');
  return name + '(' + args + ')$0';
}

function definitionPosition(source, name, cursor) {
  for (const item of [...bindingsAt(source, cursor), ...recordDeclarations(source), ...variantDeclarations(source)]) {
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

// Run the compiler directly. Never pass a document path through a shell.
function checkExecutable(configured) {
  if (configured) return configured;
  if (process.platform !== 'win32') return 'mitq';
  // install.ps1 writes a one-line launcher pointing at the native compiler.
  try {
    const launcher = fs.readFileSync(path.join(os.homedir(), '.local', 'bin', 'mitq.cmd'), 'utf8');
    const match = /^@"([^"\r\n]+\.exe)" %\*\s*$/i.exec(launcher);
    if (match && path.isAbsolute(match[1])) return match[1];
  } catch {}
  return 'mitq.exe';
}

function checkOnSave(mode, firstLine) {
  return mode === 'always' || (mode === 'strict' && /^\uFEFF?\/\/ @mitq-strict$/.test(firstLine));
}

function compilerDiagnostic(text) {
  const lines = text.trim().split(/\r?\n/u);
  const match = /^Строка (\d+)\. (.+)$/u.exec(lines[0]);
  if (!match) return null;
  // Keep compatibility with line-only output from earlier compilers.
  const location = /^\[strict\] ([a-z_][a-z_0-9]*)\.mtq: (.+)$/u.exec(match[2]);
  const info = {
    line: Math.max(0, Number(match[1]) - 1),
    message: location ? location[2] : match[2].replace(/^\[strict\] /u, ''),
    module: location?.[1]
  };
  const span = /^  --> (MTQ\d{4}) (.+):(\d+):(\d+):(\d+)$/u.exec(lines[1]);
  if (!span) return info;
  const [,code,file,line,column,width] = span;
  const frames = [];
  for (const row of lines.slice(2)) {
    const frame = /^  at ([^ (]+) \((.+):(\d+):(\d+)\)$/u.exec(row);
    if (frame) frames.push({name:frame[1], file:frame[2], line:+frame[3]-1, column:+frame[4]-1});
  }
  return {...info,code,file,line:+line-1,column:+column-1,width:+width,frames};
}

// MITQ counts scalar values. VS Code's Position.character counts UTF-16
// code units, so a non-BMP character before the token adds one extra unit.
function sourceRange(text, column, width = 1) {
  const chars = Array.from(text);
  const first = Math.max(0, Math.min(column, chars.length));
  const start = chars.slice(0, first).join('').length;
  return [start, start + chars.slice(first, first + width).join('').length];
}

function diagnosticLocation(vscode, doc, info) {
  let file = info.module;
  if (info.file && info.file !== path.basename(doc.uri.fsPath)) {
    file = /^([a-z_][a-z_0-9]*)\.mtq$/u.exec(info.file)?.[1];
  }
  const mod = file && moduleFile(file, path.dirname(doc.uri.fsPath));
  const uri = mod ? vscode.Uri.file(mod) : doc.uri;
  let line = info.line;
  let text;
  if (mod) {
    try {
      const lines = fs.readFileSync(mod,'utf8').replace(/^\uFEFF/u,'').split(/\r?\n/u);
      line = Math.min(line,lines.length-1);
      text = lines[line];
    } catch { return null; }
  } else {
    line = Math.min(line,doc.lineCount-1);
    if (info.column == null) return {uri,range:doc.lineAt(line).range};
    text = doc.lineAt(line).text;
  }
  const [start,end] = info.column == null ? [0,text.length] : sourceRange(text,info.column,info.width);
  return {uri,range:new vscode.Range(line,start,line,end)};
}

function registerChecks(vscode, context, run = require('node:child_process').execFile) {
  const {workspace, window} = vscode;
  const problems = vscode.languages.createDiagnosticCollection('mitq');
  const pending = new Map();
  const published = new Map();
  function clear(doc) {
    const job = pending.get(doc);
    pending.delete(doc);
    job?.child?.kill();
    const uri = published.get(doc);
    if (uri) problems.delete(uri);
    published.delete(doc);
  }
  function check(doc, manual) {
    if (!doc || doc.languageId !== 'mitq' || doc.uri.scheme !== 'file' || doc.isDirty || !workspace.isTrusted) {
      if (manual) window.showWarningMessage('MITQ: save a .mtq file in a trusted workspace first.');
      return;
    }
    clear(doc);
    const config = workspace.getConfiguration('mitq', doc.uri);
    if (!manual && !checkOnSave(config.get('checkOnSave', 'strict'), doc.lineAt(0).text)) return;
    const job = {};
    pending.set(doc, job);
    const exe = checkExecutable(config.get('executablePath'));
    job.child = run(exe, ['check', doc.uri.fsPath], {timeout: 30000, windowsHide: true, encoding: 'utf8'},
      (err, stdout, stderr) => {
        if (pending.get(doc) !== job) return;
        pending.delete(doc);
        if (!err) {
          if (manual) window.showInformationMessage('MITQ: OK');
          return;
        }
        const info = compilerDiagnostic(stderr || stdout);
        if (!info) {
          window.showErrorMessage('MITQ: ' + (err.code === 'ENOENT' ?
            'compiler not found. Set mitq.executablePath.' : stderr.trim() || err.message));
          return;
        }
        const location = diagnosticLocation(vscode,doc,info);
        if (!location) return;
        const {uri,range} = location;
        const diagnostic = new vscode.Diagnostic(range, info.message, vscode.DiagnosticSeverity.Error);
        diagnostic.source = 'MITQ';
        if (info.code) diagnostic.code = info.code;
        if (info.frames?.length) {
          diagnostic.relatedInformation = info.frames.flatMap(frame => {
            const caller = diagnosticLocation(vscode,doc,frame);
            if (!caller) return [];
            return [new vscode.DiagnosticRelatedInformation(
              new vscode.Location(caller.uri, caller.range), frame.name)];
          });
        }
        problems.set(uri, [diagnostic]);
        published.set(doc, uri);
        if (manual) window.showErrorMessage('MITQ: ' + (stderr || stdout).trim());
      });
  }
  context.subscriptions.push(problems,
    vscode.commands.registerCommand('mitq.check', () => check(window.activeTextEditor?.document, true)),
    workspace.onDidSaveTextDocument(doc => check(doc, false)),
    workspace.onDidChangeTextDocument(event => {
      clear(event.document);
      for (const [entry,uri] of published) {
        if (uri.fsPath === event.document.uri.fsPath) clear(entry);
      }
    }),
    workspace.onDidCloseTextDocument(clear),
    { dispose() { for (const doc of pending.keys()) clear(doc); } });
}

function activate(context) {
  const vscode = require('vscode');
  registerChecks(vscode, context);
  function declarations(document, name, position) {
    if (!name) return { functions: declarationsAt(document.getText(), document.offsetAt(position)) };
    if (!importedModules(document.getText()).has(name)) return undefined;
    if (name === 'webview') return { functions: WEBVIEW, origin: 'webview 1.0.0' };
    const dir = document.uri.scheme === 'file' ? path.dirname(document.uri.fsPath) : null;
    const file = moduleFile(name, dir);
    if (!file) return undefined;
    try {
      const source = fs.readFileSync(file,'utf8');
      return { functions: moduleFunctions(source), records: recordDeclarations(source), variants: variantDeclarations(source), file, source, origin: path.basename(file) };
    } catch {
      return undefined;
    }
  }
  const signatures = {
    provideSignatureHelp(document, position) {
      const call = callAt(document.getText(), document.offsetAt(position));
      if (!call) return undefined;
      const family = call.module && variantMembers(document.getText(),call.module.split('.'),n=>declarations(document,n));
      const functions = family ? family.variant.cases : declarations(document,call.module,position)?.functions;
      const f = functions?.find(item=>item.name===call.name);
      if (!f) return undefined;
      const info = new vscode.SignatureInformation(signatureLabel(f));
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
      const member = memberPath(before);
      if (!member) {
        if (!/:\s*[\p{L}\p{Nd}_]*$/u.test(before) || !typePosition(document.getText(),document.offsetAt(position))) return undefined;
        const names = [...TYPES,...recordDeclarations(document.getText()).map(r=>r.name),...variantDeclarations(document.getText()).map(v=>v.name)];
        return names.map(name => new vscode.CompletionItem(name,vscode.CompletionItemKind.TypeParameter));
      }
      const loadModule = name => declarations(document,name);
      const family = variantMembers(document.getText(),member,loadModule);
      if (family) return family.variant.cases.map(c=>{
        const item = new vscode.CompletionItem(c.name,vscode.CompletionItemKind.EnumMember);
        item.detail = member.join('.') + '.' + signatureLabel(c);
        if (c.params.length) item.insertText = new vscode.SnippetString(snippet(c.name,c.params));
        return item;
      });
      const found = recordMembers(document.getText(),document.offsetAt(position),member,loadModule);
      if (found) return found.record.fields.map(field=>{
        const item = new vscode.CompletionItem(field.name,vscode.CompletionItemKind.Field);
        item.detail = found.record.name + '.' + field.name + ': ' + field.type;
        return item;
      });
      if (member.length !== 1) return undefined;
      const decls = loadModule(member[0]);
      if (!decls) return undefined;
      const {functions, origin} = decls;
      const items = functions.map(f => {
        const item = new vscode.CompletionItem(
          f.name,
          vscode.CompletionItemKind.Function
        );
        item.detail = signatureLabel(f) + ' — ' + origin;
        item.insertText = new vscode.SnippetString(snippet(f.name, f.params));
        return item;
      });
      for (const variant of decls.variants || []) {
        const item = new vscode.CompletionItem(variant.name,vscode.CompletionItemKind.Enum);
        item.detail = 'variant ' + variant.name + ' — ' + origin;
        items.push(item);
      }
      for (const record of decls.records || []) {
        const item = new vscode.CompletionItem(record.name,vscode.CompletionItemKind.Struct);
        item.detail = 'record ' + record.name + ' — ' + origin;
        items.push(item);
      }
      return items;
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
      const member = memberPath(before);
      let source, uri;
      if (member) {
        const loadModule = n=>declarations(document,n);
        const found = variantMembers(document.getText(),member,loadModule) ||
          recordMembers(document.getText(),document.offsetAt(position),member,loadModule);
        if (found) {
          const field = (found.variant?.cases || found.record.fields).find(f=>f.name===name);
          if (!field) return undefined;
          const prefix = (found.module?.source || document.getText()).slice(0,field.at);
          const uri = found.module ? vscode.Uri.file(found.module.file) : document.uri;
          return new vscode.Location(uri,new vscode.Position(prefix.split('\n').length-1,field.at-prefix.lastIndexOf('\n')-1));
        }
        if (member.length !== 1) return undefined;
        const moduleName = member[0];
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
      '.', ':'
    )
  );
  context.subscriptions.push(
    vscode.languages.registerDefinitionProvider({ language: 'mitq' }, definitions)
  );
}

function deactivate() {}

module.exports = {
  activate,
  registerChecks,
  checkOnSave,
  compilerDiagnostic,
  sourceRange,
  diagnosticLocation,
  deactivate,
  codeOnly,
  importedModules,
  recordDeclarations,
  recordMembers,
  variantDeclarations,
  variantMembers,
  memberPath,
  signatureLabel,
  typePosition,
  declarationsAt,
  moduleFunctions,
  callAt,
  moduleFile,
  snippet,
  definitionPosition
};
