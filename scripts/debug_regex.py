import re

p = r"C:\Users\29369\DoubaoWork\chats\2026-09-16\new-chat-1\team-collab\src\lib\queries.ts"
with open(p, "r", encoding="utf-8") as f:
    t = f.read()

m = re.search(r"db\s*\.prepare\(", t)
print("match:", m)
if m:
    print("start:", m.start(), "end:", m.end())
    print("context:", repr(t[m.start() - 5 : m.end() + 30]))
else:
    for mm in re.finditer(r"db", t):
        print("db at", mm.start(), "next:", repr(t[mm.start() : mm.start() + 30]))
        if mm.start() > 100:
            break
