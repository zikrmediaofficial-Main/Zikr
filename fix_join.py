p = "scripts/tests/kids-content-visibility.test.ts"
s = open(p).read()
bad = '].join("' + "\n" + '")'
good = '].join("' + chr(92) + 'n")'
n = s.count(bad)
s = s.replace(bad, good)
open(p, "w").write(s)
print("fixed", n)
