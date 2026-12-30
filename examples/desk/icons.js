// Small sprites share a 28 x 28 pixel grid. No network fonts or icon library.
const ink='#32254c', cream='#fffae7';
function sprite(name,size=28) {
  const c=document.createElement('canvas'), g=c.getContext('2d');
  c.width=c.height=28; c.style.width=c.style.height=size+'px';
  c.className='sprite'; c.setAttribute('aria-hidden','true');
  const box=(x,y,w,h,color)=>{g.fillStyle=color;g.fillRect(x,y,w,h)};
  const dot=(x,y,color)=>box(x,y,1,1,color);
  function slab(x,y,w,h,fill,edge=ink){
    box(x+1,y,w-2,h,edge);box(x,y+1,w,h-2,edge);
    box(x+1,y+1,w-2,h-2,fill);
  }
  function stamp(x,y,rows,palette){
    rows.forEach((row,j)=>[...row].forEach((key,i)=>{if(palette[key])dot(x+i,y+j,palette[key])}));
  }
  function disc(x,y,r,fill) {
    for(let i=-r;i<=r;i++){
      const dx=Math.round(Math.sqrt(r*r-i*i));
      box(x-dx,y+i,dx*2+1,1,fill);
    }
  }
  function tick(x,y) {
    stamp(x,y,['....##','#..###','#####.','.###..','..#...'],{'#':'#237765'});
  }
  if(name==='tasks'){
    slab(4,4,20,23,'#428196');slab(4,3,19,22,'#65cdb8');
    box(5,4,16,1,'#acffe0');box(5,4,1,19,'#acffe0');
    slab(7,6,14,17,'#ffcfa2');box(8,7,12,14,cream);
    slab(9,3,10,5,'#e9a365');slab(11,1,6,4,'#ffd67a');
    box(10,4,8,2,'#ffdd8a');box(12,2,4,1,'#fff6cb');box(13,3,2,1,ink);
    tick(9,9);tick(9,15);box(15,11,4,1,ink);box(15,17,4,1,ink);
  }
  if(name==='notes'){
    slab(4,3,19,23,'#dc8154');slab(4,2,19,22,'#ffcb63');
    box(5,3,16,1,'#fff6af');box(5,4,2,18,'#f5a550');
    slab(9,6,11,7,'#fff4be');box(11,8,7,1,'#936145');box(11,10,4,1,'#936145');
    for(let y=5;y<23;y+=4){box(2,y,6,3,ink);box(3,y+1,4,1,'#deceff')}
    for(let i=0;i<11;i++){box(23-i,12+i,4,3,ink);box(24-i,12+i,2,2,i<3?'#ff7893':'#f79146')}
    box(12,23,4,2,ink);box(13,23,2,1,'#ffe8b0');dot(12,25,ink);
  }
  if(name==='calc'){
    slab(4,2,20,25,'#5265a2');slab(4,1,20,24,'#8abbee');
    box(6,2,16,1,'#d4f3ff');box(5,3,1,19,'#bbdeff');
    slab(7,4,14,7,'#c2f6df');box(8,5,12,1,'#73bcbe');
    box(17,6,2,3,ink);dot(15,8,ink);
    for(let i=0;i<9;i++){
      let x=7+(i%3)*5,y=12+Math.floor(i/3)*4;
      box(x,y,4,3,ink);box(x+1,y,2,2,i%3===2?'#ff9c82':cream)
    }
  }
  if(name==='focus'){
    slab(11,1,6,4,'#feb471');box(12,4,4,2,ink);
    slab(19,4,5,5,'#e5d5ff');disc(14,16,11,ink);disc(14,15,11,ink);
    disc(14,15,10,'#dc5965');disc(14,14,9,'#ff9784');disc(14,15,8,ink);disc(14,15,7,cream);
    box(13,8,2,2,'#f2a579');box(13,20,2,2,'#f2a579');box(7,14,2,2,'#f2a579');box(19,14,2,2,'#f2a579');
    box(13,10,2,6,ink);box(14,15,4,2,ink);box(13,14,2,2,'#ee6169');box(7,7,3,1,'#ffdcca');
  }
  if(name==='paint'){
    disc(12,15,11,ink);disc(12,15,10,'#d98551');disc(12,14,10,'#ffcb85');
    disc(15,18,3,ink);disc(15,18,2,'#fff0c4');
    [[7,17,'#9b6adf'],[7,11,'#549bef'],[12,8,'#ed5b6f'],[17,10,'#5bbb93'],[10,22,'#fffbb4']].forEach(([x,y,col])=>{disc(x,y,2,col);dot(x-1,y-1,cream)});
    for(let i=0;i<12;i++){ box(23-i,2+i,4,4,ink);box(24-i,3+i,2,2,i>8?'#eee4ff':'#b77645') }
    stamp(9,13,['..####.','.##cc##','.#bbb#.','##bbb#.','#bb##..','###....'],{'#':ink,c:'#50bdf4',b:'#5362b8'});
  }
  if(name==='settings'){
    for(let i=0;i<8;i++){
      let x=Math.round(13.5+Math.cos(i*Math.PI/4)*9.5),y=Math.round(13.5+Math.sin(i*Math.PI/4)*9.5);
      slab(x-3,y-3,7,7,'#b1a8e8');
    }
    disc(14,14,10,ink);disc(14,14,9,'#8a80bf');disc(14,13,8,'#cfcbfe');
    for(let i=0;i<8;i++){
      const x=Math.round(13.5+Math.cos(i*Math.PI/4)*9),y=Math.round(13.5+Math.sin(i*Math.PI/4)*9);
      box(x-1,y-1,3,3,'#cfcaff');
    }
    disc(14,14,5,ink);disc(14,14,4,'#7e78ac');disc(14,15,3,'#f2e9ff');
    box(8,8,4,1,cream);box(8,9,1,2,cream);
  }
  if(name==='flower'){
    const leaf={'#':ink,g:'#459782',a:'#8bcd83',l:'#b6df86'};
    box(13,7,2,13,ink);box(14,8,1,11,'#52927c');
    stamp(4,11,['######....','#laaaa##..','.#laaagg#.','..##aaggg#','....######'],leaf);
    stamp(15,9,['......###','....##ll#','..##llaa#','.#laaag#.','#aaggg#..','#####....'],leaf);
    [[10,5],[14,3],[18,5],[17,9],[11,9]].forEach(([x,y])=>disc(x,y,3,ink));
    [[10,5],[14,3],[18,5],[17,9],[11,9]].forEach(([x,y])=>disc(x,y,2,'#ffaca5'));
    disc(14,6,3,ink);disc(14,6,2,'#ffce55');dot(13,5,cream);
    stamp(6,17,['################','#lrrrrrrrrrrrro#','################','.#lrooooooooog#.','.#lr#rrrrr#rog#.','.#lr#rrrrr#rog#.','..#rrr###rrrg#..','..#orrrrrrrog#..','...##########...'],{'#':ink,l:'#ffdd9e',r:'#ff996b',o:'#e67562',g:'#ab5562'});
    box(2,5,1,3,'#ec9455');box(1,6,3,1,'#ec9455');
    box(25,15,1,3,'#ec9455');box(24,16,3,1,'#ec9455');
  }
  if(name==='start'){
    disc(19,6,4,ink);disc(19,6,3,'#ffb654');
    stamp(0,5,['........##..................','.......####.................','.......#ll#.................','......#llll#................','......#llal#................','.....#lllalb#...............','.....#llaalb#.....##........','....#llaaaalb#...####.......','....#llaaaalb#..#llal#......','...#llaa#aaalb##llaabl#.....','...#llab#aaaalblaaaabb#.....','..#llab###aaaaaaabb#aab#....','..#llab#.#aaaaaabb##aalb#...','.#llab#...#aaaabb#..#aalb#..','.#laab#...#aaabb#...#aaab#..','#laaab#....#abb#.....#aaab#.','#######....####......######.'],{'#':ink,l:'#b2f6ff',a:'#63c8ec',b:'#4277c7'});
  }
  return c
}
function glyph(name,size=18) {
  const paths={
    close:'M5 5L15 15M15 5L5 15', minimize:'M4 14H16', maximize:'M4 4H16V16H4ZM4 7H16',
    restore:'M7 6V3H17V13H14M3 7H13V17H3Z',plus:'M10 4V16M4 10H16',
    back:'M12 4L6 10L12 16',next:'M8 4L14 10L8 16',trash:'M3 5H17M7 5V2H13V5M5 6L6 17H14L15 6M9 8V14M11 8V14',
    check:'M3 10L8 15L17 5',edit:'M3 17L4 12L13 3L17 7L8 16ZM11 5L15 9',undo:'M7 4L2 9L7 14M3 9H12Q17 9 17 15',
    redo:'M13 4L18 9L13 14M17 9H8Q3 9 3 15',erase:'M2 12L12 2L18 8L9 17H7ZM6 8L12 14M9 17H18',
    speaker:'M2 8H5L10 4V16L5 12H2ZM13 7Q16 10 13 13M16 4Q21 10 16 16',
    mute:'M2 8H5L10 4V16L5 12H2ZM13 8L18 13M18 8L13 13',
    desktop:'M2 3H18V14H2ZM10 14V17M6 17H14',power:'M10 2V9M6 5A7 7 0 1 0 14 5',
    play:'M5 3L16 10L5 17Z',pause:'M6 4V16M14 4V16',reset:'M3 4V9H8M3 9A7 7 0 1 1 5 15',
    calendar:'M3 5H17V17H3ZM3 9H17M6 3V6M14 3V6',left:'M4 4H17V16H4ZM8 4V16',
    del:'M2 10L7 4H18V16H7ZM9 8L14 13M9 13L14 8'
  };
  return '<svg aria-hidden="true" viewBox="0 0 20 20" width="'+size+'" height="'+size+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="square"><path d="'+paths[name]+'"/></svg>'
}
function pixelTime(canvas,time){
  const patterns=[
    [14,17,17,17,17,17,14],[4,12,4,4,4,4,14],[14,17,1,14,16,16,31],
    [30,1,1,14,1,1,30],[2,6,10,18,31,2,2],[31,16,16,30,1,1,30],
    [14,16,16,30,17,17,14],[31,1,2,4,8,8,8],[14,17,17,14,17,17,14],[14,17,17,15,1,1,14]
  ];
  const g=canvas.getContext('2d');
  g.clearRect(0,0,canvas.width,canvas.height);
  let x=0;
  for(const ch of time){
    if(ch===':'){g.fillStyle='#ffd49e';g.fillRect(x+1,2,1,1);g.fillRect(x+1,5,1,1);x+=3;continue}
    g.fillStyle=cream;
    [...patterns[Number(ch)]].forEach((row,y)=>{
      for(let col=0;col<5;col++)if(row&(16>>col))g.fillRect(x+col,y,1,1);
    });
    x+=6;
  }
}
