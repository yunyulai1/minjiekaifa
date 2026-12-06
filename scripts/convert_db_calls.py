# 把 db.prepare(...).get/all/run(...) 转换为 db 包装函数 get/all/run(...)
import re
import os

FILES = [
    r"C:\Users\29369\DoubaoWork\chats\2026-09-16\new-chat-1\team-collab\src\lib\queries.ts",
    r"C:\Users\29369\DoubaoWork\chats\2026-09-16\new-chat-1\team-collab\src\lib\actions.ts",
    r"C:\Users\29369\DoubaoWork\chats\2026-09-16\new-chat-1\team-collab\src\lib\auth.ts",
]

def find_matching_paren(s, start):
    """从 start 位置（'(' 处）找到匹配的 ')' 下标"""
    depth = 0
    for i in range(start, len(s)):
        if s[i] == "(":
            depth += 1
        elif s[i] == ")":
            depth -= 1
            if depth == 0:
                return i
    return -1

def transform(text):
    out = []
    i = 0
    while i < len(text):
        idx = text.find("db.prepare(", i)
        if idx == -1:
            out.append(text[i:])
            break
        out.append(text[i:idx])
        # 找到 SQL 参数的左括号
        open_idx = text.find("(", idx)
        if open_idx == -1:
            out.append(text[idx:])
            break
        close_idx = find_matching_paren(text, open_idx)
        if close_idx == -1:
            out.append(text[idx:])
            break
        sql = text[open_idx + 1:close_idx]
        rest = text[close_idx + 1:]
        # 判断后面是否紧跟 .all( / .get( / .run(
        m = re.match(r"\.(all|get|run)\(", rest)
        if not m:
            # 不是这三个方法，原样保留
            out.append(text[idx:close_idx + 1])
            i = close_idx + 1
            continue
        method = m.group(1)
        arg_open = close_idx + 1 + len(m.group(0)) - 1  # '(' 位置
        arg_close = find_matching_paren(text, arg_open)
        if arg_close == -1:
            out.append(text[idx:])
            break
        args = text[arg_open + 1:arg_close]
        if args.strip():
            out.append(f"{method}({sql}, {args})")
        else:
            out.append(f"{method}({sql})")
        i = arg_close + 1
    return "".join(out)

for f in FILES:
    with open(f, "r", encoding="utf-8") as fh:
        content = fh.read()
    new_content = transform(content)
    if new_content != content:
        with open(f, "w", encoding="utf-8") as fh:
            fh.write(new_content)
        print("转换:", os.path.basename(f))
    else:
        print("无变化:", os.path.basename(f))
