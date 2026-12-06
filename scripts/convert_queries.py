# 转换 queries.ts：把跨行的 db.prepare(...).get/all(...) 改为包装函数
import re

PATH = r"C:\Users\29369\DoubaoWork\chats\2026-09-16\new-chat-1\team-collab\src\lib\queries.ts"

def find_matching_paren(s, start):
    depth = 0
    for i in range(start, len(s)):
        if s[i] == "(":
            depth += 1
        elif s[i] == ")":
            depth -= 1
            if depth == 0:
                return i
    return -1

with open(PATH, "r", encoding="utf-8") as f:
    text = f.read()

out = []
i = 0
changed = 0
while i < len(text):
    m = re.search(r"db\s*\.prepare\(", text[i:])
    if not m:
        out.append(text[i:])
        break
    start = i + m.start()
    out.append(text[i:start])
    open_idx = i + m.end() - 1  # '(' 位置（相对 text）
    close_idx = find_matching_paren(text, open_idx)
    if close_idx == -1:
        out.append(text[start:])
        break
    sql = text[open_idx + 1:close_idx]
    rest = text[close_idx:]  # 从 prepare 调用的右括号 ')' 开始
    if not rest.startswith(")"):
        out.append(text[start:close_idx + 1])
        i = close_idx + 1
        continue
    am = re.match(r"\s*\.(all|get|run)\(", rest[1:])
    if not am:
        out.append(text[start:close_idx + 1])
        i = close_idx + 1
        continue
    method = am.group(1)
    arg_open = close_idx + am.end()  # '(' 位置（相对 text）
    arg_close = find_matching_paren(text, arg_open)
    if arg_close == -1:
        out.append(text[start:])
        break
    args = text[arg_open + 1:arg_close]
    if args.strip():
        out.append(f"{method}({sql}, {args})")
    else:
        out.append(f"{method}({sql})")
    changed += 1
    i = arg_close + 1

new_text = "".join(out)
with open(PATH, "w", encoding="utf-8") as f:
    f.write(new_text)
print("转换调用数:", changed)
print("残留 db.prepare:", new_text.count("db") > 0 and "有" or "无")
