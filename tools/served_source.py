"""The bytes the site serves for a repository file: LF line ends, and scripts and styles without comments or indentation.

The repository keeps the commented source. Every line break stays, so an error report's line number matches the source.
The offline packs, asset-list.json and the Pages artifact all take their bytes from served_bytes()."""
import re
from pathlib import PurePosixPath

TEXT = {'.html', '.md', '.js', '.json', '.css', '.webmanifest'}
WORD = re.compile(r'[\w$\u0080-\uffff]+')
# After these a slash starts a regular expression, not a division.
BEFORE_REGEX = set('return typeof instanceof in of new delete void throw case do else yield await default'.split())
CONDITION = {'if', 'while', 'for', 'with'}


def strip_js(text):
    out, scopes, last, i, end, at_start = [], [], '', 0, len(text), True
    while i < end:
        char = text[i]
        if char in ' \t':
            while i < end and text[i] in ' \t':
                i += 1
            if not at_start and i < end and text[i] != '\n' and not text.startswith('//', i):
                out.append(' ')
            continue
        if char == '\n':
            while out and out[-1] == ' ':
                out.pop()
            out.append('\n')
            at_start, i = True, i + 1
            continue
        if text.startswith('//', i):
            stop = text.find('\n', i)
            i = end if stop < 0 else stop
            continue
        if text.startswith('/*', i):
            stop = text.index('*/', i) + 2
            lines = text.count('\n', i, stop)
            if lines:
                out.append('\n' * lines)
                at_start = True
            elif not at_start:
                out.append(' ')
            i = stop
            continue
        at_start = False
        if char in '"\'':
            j = i + 1
            while text[j] != char:
                j += 2 if text[j] == '\\' else 1
            out.append(text[i:j+1])
            i, last = j + 1, 'value'
            continue
        if char == '`' or char == '}' and scopes and scopes[-1] == '${':
            if char == '}':
                scopes.pop()
            j = i + 1
            while text[j] != '`' and not text.startswith('${', j):
                j += 2 if text[j] == '\\' else 1
            if text[j] == '`':
                j, last = j + 1, 'value'
            else:
                scopes.append('${')
                j, last = j + 2, '{'
            out.append(text[i:j])
            i = j
            continue
        if char == '/' and (last in BEFORE_REGEX or last in ('', '=>', 'condition)') or
                            len(last) == 1 and last in '(,=:[!&|?{};+-*%<>~^}'):
            j, in_class = i + 1, False
            while in_class or text[j] != '/':
                if text[j] == '\n':
                    raise ValueError('Unreadable expression: ' + text[i:i+60])
                in_class = text[j] == '[' or in_class and text[j] != ']'
                j += 2 if text[j] == '\\' else 1
            out.append(text[i:j+1])
            i, last = j + 1, 'value'
            continue
        word = WORD.match(text, i)
        if word:
            out.append(word[0])
            i = word.end()
            last = word[0] if last != '.' and (word[0] in BEFORE_REGEX or word[0] in CONDITION) else 'value'
            continue
        if text.startswith('=>', i):
            out.append('=>')
            i, last = i + 2, '=>'
            continue
        if char == '{':
            scopes.append('{')
        elif char == '(':
            scopes.append('condition(' if last in CONDITION else '(')
        elif char in '})' and scopes:
            if scopes.pop() == 'condition(':
                out.append(char)
                i, last = i + 1, 'condition)'
                continue
        out.append(char)
        i, last = i + 1, char
    return ''.join(out)


CSS_PART = re.compile(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'|/\*[\s\S]*?\*/|^[ \t]+|[ \t]+$', re.M)


def strip_css(text):
    def part(match):
        found = match[0]
        if found[0] in '"\'':
            return found
        return '\n' * found.count('\n') or ' ' if found[0] == '/' else ''
    return CSS_PART.sub(part, text)


def strip_html(text):
    # Markup keeps its spacing. Only the inline scripts and styles change.
    return re.sub(r'(<(script|style)>)([\s\S]*?)(</\2>)',
                  lambda m: m[1] + (strip_js if m[2] == 'script' else strip_css)(m[3]) + m[4], text)


def served_bytes(path, data):
    suffix = PurePosixPath(path).suffix
    if suffix not in TEXT:
        return data
    data = data.replace(b'\r\n', b'\n')
    strip = {'.js': strip_js, '.css': strip_css}.get(suffix) or (strip_html if str(path) == 'index.html' else None)
    return strip(data.decode('utf-8')).encode('utf-8') if strip else data
