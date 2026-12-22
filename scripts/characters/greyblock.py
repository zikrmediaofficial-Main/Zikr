import sys
sys.path.insert(0,'/workspace/build')
from buildmouths import cells_from, align, CELL_W, CELL_H, masks
from PIL import Image

def build(src,dst):
    cells,bg=cells_from(src)
    cells,reps=align(cells)
    block=Image.new('RGB',(CELL_W*3,CELL_H*2),bg)
    for i,c in enumerate(cells):
        cell=Image.new('RGB',(CELL_W,CELL_H),bg)
        cell.paste(c,(0,0),c)
        block.paste(cell,((i%3)*CELL_W,(i//3)*CELL_H))
    block.save(dst)
    print(dst, block.size, 'bg', [int(v) for v in bg], 'shifts', [(int(a),int(b)) for a,b,_ in reps], 'minIoU %.3f'%min(r[2] for r in reps))
    return block

if __name__=='__main__':
    build(sys.argv[1],sys.argv[2])
