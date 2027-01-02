import {spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../',import.meta.url));
const consoleOnly = process.argv.includes('--console-only');
const native = process.argv.includes('--native');
const executables = process.argv.slice(2).filter(x=>x!=='--native' && x!=='--console-only').map(x=>resolve(x));
if (!executables.length) executables.push(join(root,'dist',process.platform==='win32'?'mitq.exe':'mitq'));
const cases = [
  ["print 2+3*4, (2+3)*4, 12/3/2", "14 20 2\n", ""],
  ["x=1 repeat 3 {repeat 2 {x=x+1}} print x", "7\n", ""],
  ['n=3 while n>0 {print n n=n-1} while false {print missing} print n','3\n2\n1\n0\n',''],
  ['i=0 while true {i=i+1 if i<3 {continue} if i==5 {break} print i}', '3\n4\n',''],
  ['i=0 repeat 5 {i=i+1 if i==2 {continue} if i==4 {break} print i} print i','1\n3\n4\n',''],
  ['for item in [1,"Բ",false,[2]] {print item}', '1\nԲ\nfalse\n[2]\n',''],
  ['x=42 for x in [] {print missing} print x for x in [1,2] {} print x','42\n2\n',''],
  ['fn items(){print "once" return [4,5]} for v in items(){print v}', 'once\n4\n5\n',''],
  ['a=[10,20] for v in a {a[1]=99 a=append(a,30) print v} print a','10\n20\n[10, 99, 30, 30]\n',''],
  ['fn empty(){} for v in [empty(),false,0,""] {print v}', 'null\nfalse\n0\n\n',''],
  ['for i in range(3){print i} for i in range(-2,1){print i} for i in range(6,-1,-2){print i}', '0\n1\n2\n-2\n-1\n0\n6\n4\n2\n0\n',''],
  ['for i in range(-1) {print 1} for i in range(2,2) {print 2} for i in range(1,5,-1) {print 3}', '', ''],
  ['fn bound(n){print n return n} for i in range(bound(2),bound(6),bound(2)){print i i=999}', '2\n6\n2\n2\n4\n',''],
  ['for i in range(9007199254740991) {if i<2 {continue} print i break}', '2\n',''],
  ['for i in range(9007199254740990,9007199254740991,4) {print i==9007199254740990}', 'true\n',''],
  ['fn range(x){return [x]} print range(2) for n in (range(7)){print n}', '[2]\n7\n',''],
  ['n=0 repeat 3 {for x in [1,2,3] {if x==2 {continue} repeat 4 {n=n+x break} while true {break} if x==3 {break}}} print n','12\n',''],
  ['fn pick(a){for x in a {while true {repeat 2 {return x}}} return 0} print pick([3]),pick([])','3 0\n',''],
  ['fn sum(n){for i in range(n){return n+sum(n-1)} return 0} print sum(8)','36\n',''],
  ['while 1 {}','','Условие'],
  ['for x in 1 {}','','массив'],
  ['for x in range(0,2,0) {}','','нулевым'],
  ['for x in range(1.5) {}','','целые'],
  ['for x in range(true) {}','','целые'],
  ['for x in range(9007199254740992) {}','','целые'],
  ['for x in range() {}','','аргументов'],
  ['for x in range(1,2,3,4) {}','','аргументов'],
  ['for x [1] {}','','Ожидалось "in"'],
  ['for break in [] {}','','Ожидалось имя'],
  ['print 1 break','','break вне цикла'],
  ['while false {} if false {continue}','','continue вне цикла'],
  ['fn wrong(){break} while true {wrong()}','','break вне цикла'],
  ["if 3!=3 {print 0} else {print -2.5}", "-2.5\n", ""],
  ['if true {print 1} else if missing {print 2} else {print 3}', '1\n',''],
  ['if false {} else if false {} else if true {print 3} else if 1/0>0 {} else {print 5}', '3\n',''],
  ['if false {} else /* choice */ if false {} print 9', '9\n',''],
  ['if false {}'+' else if false {}'.repeat(300)+' else {print 9}', '9\n',''],
  ['fn grade(n){if n<0 {return "-"} else if n%2==0 {if n==0 {return "zero"} else if n>0 {return "even"}} else {return "odd"}} print grade(-1),grade(0),grade(2),grade(3)', '- zero even odd\n',''],
  ['if false {}\nelse if 1 {}','','Условие'],
  ['print 17%5,17%5*4,20/4%3,2+7%4*3,7%4%2', '2 8 2 11 1\n',''],
  ['print -7%3,7%-3,-7%-3,-8%4,7.5%2,1e20%3,1%0.125', '-1 1 -1 0 1.5 1 0\n',''],
  ['print 2%-0', '', 'Деление на ноль'],
  ['print "3"%2', '', 'Ожидалось число'],
  ['x=10 x+=2*4 x-=3 x*=1+2 x/=2+1 print x', '15\n',''],
  ['x=10 x/=2 // half\nx*=3 /* scale */ x-=-1 print x', '16\n',''],
  ['s="a" s+="b"+"c" a=[s] a[0]+="!" print s,a[0]', 'abc abc!\n',''],
  ['fn mark(i){print i return i} a=[[1,2],[3,4]] b=a a[mark(1)][mark(0)]+=mark(7)*2 print a,b', '1\n0\n7\n[[1, 2], [17, 4]] [[1, 2], [3, 4]]\n',''],
  ['a=[[8]] a[0][0]-=2 a[0][0]*=3 a[0][0]/=4 print a', '[[4.5]]\n',''],
  ['n=0 for i in range(10) {if i%2==0 {continue} else if i>5 {break} n+=i} print n', '9\n',''],
  ['x+=1', '', 'Неизвестная'],
  ['x=1\nx/=0', '', 'Строка 2'],
  ['x="a" x-=1', '', 'Ожидалось число'],
  ['fn rhs(){print "unexpected" return 1} a=[] a[0]+=rhs()', '', 'Индекс'],
  ['// hello\n name="Մի" print name+"տք"', "Միտք\n", ""],
  ["print 1\nprint 2/0", "1\n", "Строка 2"],
  ["repeat -1 {}", "", "целое"],
  ["print x", "", "Неизвестная"],
  ["if true { print 1", "", "Ожидалось"],
  ["if 1 {}", "", "Условие"],
  ["print 1 == 1, 2 <= 3, 5 >= 6", "true true false\n", ""],
  ["n=3;repeat n {n=n-1} print n", "0\n", ""],
  ["repeat 0 {print unknown} if false {print 1/0}", "", ""],
  ["print 123; if true {", "", "Ожидалось"],
  ["print 1,missing", "", "Неизвестная"],
  ["repeat 2.5 {}", "", "целое"],
  ["print true+2", "", "Ожидалось число"],
  ['print "x"+1', "", "Ожидалось число"],
  ['print true==1, "x"!="y", false==false', "false true true\n", ""],
  ['s="A" t=s repeat 4 {s=s+"B"} t=t print s,t', "ABBBB A\n", ""],
  ["print \"\\u0410\\n\\x42\\101\\t\\\"\\\\\\U0001F642\"", 'А\nBA\t"\\🙂\n', ""],
  ["print \"a\\000b\"==\"a\", \"a\\000\"+\"b\"", "false a\0b\n", ""],
  ["\ufeff/* hi\n */ _a2=.25;print -(-_a2),1_000,0x1.8p2", "0.25 1000 6\n", ""],
  ["print 0.1+0.2,1e6,1e-5", "0.30000000000000004 1e+06 1e-05\n", ""],
  ["if true {x=10} print x", "10\n", ""],
  ["print 3>2,1<0,1>=1,2!=2", "true false true false\n", ""],
  ["print 1 }", "", "Лишняя скобка"],
  ["x=0 repeat 100000 {x=x+1} print x", "100000\n", ""],
  ["//" + "x".repeat(20000) + "\nprint 42", "42\n", ""],
  ["", "", ""],
  ["f=sq fn sq(n){return n*n} print f(5),f==sq,f==len", "25 true false\n", ""],
  ["fn apply(f,x){return f(x)} print apply(len,[1,2])", "2\n", ""],
  ['double=fn(x){return x*2} print type(double),double(6),double==double,double==fn(x){return x*2}', 'function 12 true false\n',''],
  ['fn apply(f,x){return f(x)} print apply(fn(x){return x*x},5)', '25\n',''],
  ['ops=[fn(x){return x+1},fn(x){return x-1}] print ops[0](10),ops[1](10)', '11 9\n',''],
  ['d={"run":fn(x,y=x+1){return y}} print d["run"](5),d["run"](3,null)', '6 null\n',''],
  ['print fn(x){return x+1}(4)*3,(fn(){})() fn(x){print x}("ok")', '15 null\nok\n',''],
  ['fn choose(flag){if flag{return fn(x){return x*2}} return fn(x){return x+1}} print choose(true)(5),choose(false)(5)', '10 6\n',''],
  ['outer=fn(x){local=x+1 f=fn(x){local=x*2 return local} y=f(4) return local+y+x} print outer(3)', '19\n',''],
  ['fn work(f=fn(x,y=x+1){return y},x=2){return f(x)} print work(),work(fn(x){return x*3})', '3 6\n',''],
  ['fn work(f=fn(){},x=y,y=1){}', '', 'Значение по умолчанию'],
  ['fn factory(){return fn(){return fn(x){return x+1}}} print factory()()(4)', '5\n',''],
  ['x=5 fn make(x){return fn(){return x}} print make(7)(),x', '7 5\n',''],
  ['fn counter(n=0){return fn(step=1){n+=step return n}} a=counter() b=counter(10) print a(),a(),b(),a(3),b()', '1 2 11 5 12\n',''],
  ['fn pair(){n=0 return [fn(){n+=1},fn(){return n}]} a=pair() b=pair() a[0]() a[0]() print a[1](),b[1]()', '2 0\n',''],
  ['fn make(){x=1 get=fn(){return x} x=9 return get} print make()()', '9\n',''],
  ['fn make(){get=fn(){return later} later=12 return get} print make()()', '12\n',''],
  ['fn outer(x){return fn(){return fn(y){x+=y return x}}} mid=outer(10) a=mid() b=mid() print a(2),b(3)', '12 15\n',''],
  ['fn make(x){return fn(x){return fn(){x+=1 return x}}} a=make(1)(9) print a(),a()', '10 11\n',''],
  ['fn make(x){return fn(y=x){x+=1 return y}} f=make(3) print f(),f(90),f()', '3 90 5\n',''],
  ['fn make(x=3,read=fn(){return x}){x+=2 return read} print make()(),make(8)(),make(1,fn(){return 42})()', '5 10 42\n',''],
  ['fn make(v="default"){return fn(){return v}} print make()(),make(null)(),make(false)(),make(0)()', 'default null false 0\n',''],
  ['fn make(){a=[{"n":1}] return [fn(){a[0]["n"]+=1},fn(){return a}]} p=make() p[0]() print p[1]()','[{n: 2}]\n',''],
  ['fn make(f){return fn(x){return f(x)}} g=make(fn(x){return x*3}) print g(5),make(len)("abc")','15 3\n',''],
  ['fn make(n){return fn(){return n}} a=make(4) b=a print type(a),a==b,a==make(4),b()','function true false 4\n',''],
  ['fn make(){f=fn(n){if n<2{return 1} return n*f(n-1)} return f} print make()(6)', '720\n',''],
  ['fn make(){even=fn(n){if n==0{return true} return odd(n-1)} odd=fn(n){if n==0{return false} return even(n-1)} return even} print make()(12),make()(7)', 'true false\n',''],
  ['fn make(){all=[] for i in range(3){all=append(all,fn(){return i})} return all} a=make() print a[0](),a[2]()', '2 2\n',''],
  ['fn make(n){return fn(){return n/0}} f=make(1)\nf()', '', 'Строка 1. Деление на ноль'],
  ['fn make(x){return fn(y){return x+y}} make(2)()', '', 'Неверное число аргументов'],
  ['print total(4),total(5,3) fn total(x:number,n:number=2):number{return x*n}', '8 15\n',''],
  ['fn choose(flag:boolean,x,y:any):any{if flag{return x} return y} print choose(true,1,null),choose(false,[],{"a":2})', '1 {a: 2}\n',''],
  ['fn show(name:string?=null):string{if name==null{return "Guest"} return name} print show(),show(null),show("Ani")','Guest Guest Ani\n',''],
  ['fn id(x:null):null{return x} fn empty():null{} fn nothing():number?{return;} print id(null),empty(),nothing()','null null null\n',''],
  ['fn items(a:array):array{return a} fn record(d:dictionary):dictionary{return d} a=[1,"x",null] d={"a":a} print items(a)==a,record(d)==d','true true\n',''],
  ['fn pick(f:function):function{return f} print pick(len)([1,2]),pick(fn(v:number):number{return v+1})(3)','2 4\n',''],
  ['fn fact(n:number):number{if n<2{return 1} return n*fact(n-1)} print fact(5)','120\n',''],
  ['fn make(n:number=1):function{return fn(step:number=1):number{n+=step return n}} f=make() print f(),f(3)','2 5\n',''],
  ['fn make(x:number):string{f=fn(x:string):number{return len(x)} return str(f("ab")+x)} print make(2)','4\n',''],
  ['fn cost(x:number=2,n:number=x+1,f:function=fn(v:number):number{return v*2}):number{return f(n)} print cost(),cost(3)','6 8\n',''],
  ['fn maybe(n:number?):number?{return n} print maybe(null),maybe(3)','null 3\n',''],
  ['fn good(x:number="bad"):number{return x} print good(5)','5\n',''],
  ['fn f(number:number,string:string,boolean:boolean):array{return [number,string,boolean]} print f(1,"a",true)','[1, a, true]\n',''],
  ['fn f(\n x: number\n):number {print "body" return x}\nf("3")','','Строка 2. Параметр x функции f — ожидался тип number, получен string'],
  ['fn f(x:number,y:number=1/0){} f(false)','','ожидался тип number, получен boolean'],
  ['fn f(x:number="bad"){} f()','','ожидался тип number, получен string'],
  ['fn f(x:string="ok"){} f(null)','','ожидался тип string, получен null'],
  ['fn f(x:string?){} f(false)','','ожидался тип string?, получен boolean'],
  ['fn f(x:string?){} f()','','Неверное число аргументов'],
  ['fn f(x:dictionary){} f([])','','ожидался тип dictionary, получен array'],
  ['fn f(x:array){} f({})','','ожидался тип array, получен dictionary'],
  ['fn f(x:function){} f(2)','','ожидался тип function, получен number'],
  ['fn f(x:boolean){} f(0)','','ожидался тип boolean, получен number'],
  ['fn f(x:null){} f("null")','','ожидался тип null, получен string'],
  ['fn f(x):number{\n if x {\n return "bad"\n } return 1\n} f(true)','','Строка 3. Результат функции f — ожидался тип number, получен string'],
  ['fn f():number{\n}\nf()','','Строка 2. Результат функции f — ожидался тип number, получен null'],
  ['fn f():string{return;} f()','','ожидался тип string, получен null'],
  ['fn f():number{g=fn():string{return "ok"} return g()} f()','','Результат функции f'],
  ['fn make(n:number):function{return fn():string{return n}} make(1)()','','ожидался тип string, получен number'],
  ['a=[fn(n:number):number{return n}] a[0](null)','','ожидался тип number, получен null'],
  ['fn f(a:integer){}','','Неизвестный тип integer'],
  ['fn f():money{}','','Неизвестный тип money'],
  ['fn f(a:){}','','Ожидалось имя типа'],
  ['fn f():{}','','Ожидалось имя типа'],
  ['fn f(a:number??){}','','Лишний знак ?'],
  ['fn f(a:any?){}','','Лишний знак ?'],
  ['fn f():null?{}','','Лишний знак ?'],
  ['fn f(a:number=b,b:number=1){}','','Значение по умолчанию'],
  ['record User {name:string,age:number,} u=User{age:24,name:"Ani",} print type(u),u.name,u["age"],str(u)','User Ani 24 User {age: 24, name: Ani}\n',''],
  ['record Empty{} e=Empty{} print e,type(e),e==e,e==Empty{}','Empty {} Empty true false\n',''],
  ['record Flag{ok:boolean,reason:string?} f=Flag{ok:true,reason:null} f.reason="ok" print f.ok,f.reason','true ok\n',''],
  ['record Info{data:any,empty:null} i=Info{data:1,empty:null} i.data=[true,"ok"] print i.data,i.empty','[true, ok] null\n',''],
  ['record Item{cost:number} fn raise(x:Item):Item{x.cost*=2 return x} a=Item{cost:3} b=raise(a) print a.cost,b.cost,raise(b).cost','3 6 12\n',''],
  ['record Cell{value:number} record Box{item:Cell} a=[Box{item:Cell{value:3}}] b=a a[0].item.value+=2 print a[0].item.value,b[0].item.value','5 3\n',''],
  ['record Group{names:array,props:dictionary} g=Group{names:["Ani"],props:{"n":1}} g.names[0]+="!" g.props["n"]+=2 print g.names,g.props','[Ani!] {n: 3}\n',''],
  ['record Node{value:number,next:Node?} node=Node{value:2,next:null} n=Node{next:node,value:1} n.next.value=4 print n.next.value,node.value','4 2\n',''],
  ['record Job{run:function} j=Job{run:fn(n:number):number{return n*2}} print j.run(3)','6\n',''],
  ['record Foo{n:number} fn get(v:Foo?=null):Foo?{return v} print get(),get(Foo{n:5}).n','null 5\n',''],
  ['record Foo{n:number} fn get(v:Foo=Foo{n:7}):number{return v.n} print get(),get(Foo{n:4})','7 4\n',''],
  ['record Pair{x:number,y:number} fn mark(i){print i return i} p=Pair{y:mark(1),x:mark(2)} print p.x,p.y','1\n2\n2 1\n',''],
  ['record A{x:number} a=A{x:3} fn key(){print "key" return "x"} a[key()]+=2 print a.x','key\n5\n',''],
  ['record A{x:number} a=A{x:3} a.y=4','','Неизвестное поле A.y'],
  ['record A{x:number} a=A{x:3} print a.y','','Неизвестное поле A.y'],
  ['record A{x:number} a=A{x:3} a["x"]="3"','','Поле A.x — ожидался тип number, получен string'],
  ['record A{x:number} a=A{x:3} a.x=null','','Поле A.x — ожидался тип number, получен null'],
  ['record A{x:number} a=A{x:3} print a[0]','','Имя поля должно быть строкой'],
  ['record A{x:number} a=A{\nx:"bad"\n}','','Строка 2. Поле A.x'],
  ['record A{x:number} a=A{x:1,y:2}','','Неизвестное поле A.y'],
  ['record A{x:number} a=A{x:1,x:2}','','Повтор поля A.x'],
  ['record A{x:number?} a=A{}','','Не задано поле A.x'],
  ['record A{x:number,x:string}','','Повтор поля A.x'],
  ['record A{} record A{}','','Запись уже определена'],
  ['record A{x}','','Укажите тип поля A.x'],
  ['record number{x:number}','','Недопустимое имя записи'],
  ['record A{x:Missing}','','Неизвестный тип Missing'],
  ['fn make(){record A{x:number}}','','верхнем уровне'],
  ['record A{x:number} fn use(a:A){} use({"x":1})','','ожидался тип A, получен dictionary'],
  ['record A{x:number} record B{x:number} fn f():A{return B{x:1}} f()','','ожидался тип A, получен B'],
  ['record A{} record B{} record Box{a:A?} b=Box{a:null} b.a=B{}','','Поле Box.a — ожидался тип A?, получен B'],
  ['record A{} fn use(x:dictionary){} use(A{})','','ожидался тип dictionary, получен A'],
  ['record A{x:number} a=A{x:1} a["extra"]=true','','Неизвестное поле A.extra'],
  ['record=5 print record','5\n',''],
  ['variant V{A,B} variant W{A} print V.A==V.A(),V.A==V.B,V.A==W.A,type(V.A),V.A','true false false V V.A\n',''],
  ['variant R{Ok(value:number),Err(message:string),Pending} fn f(r:R):string{return match r{R.Ok(v)=>str(v),R.Err(m)=>m,R.Pending=>"wait"}} print f(R.Ok(42)),f(R.Err("bad")),f(R.Pending)','42 bad wait\n',''],
  ['variant P{Point(x:number,y:number),Empty} p=P.Point(2,3) print p,match p {P.Point(_,y)=>y,_=>0}','P.Point(2, 3) 3\n',''],
  ['variant V{A(number),B} fn next(){print "once" return V.A(5)} print 2*match next(){V.B=>1/0,V.A(n)=>n+1}','once\n12\n',''],
  ['variant V{X(number),Y} n=9 match V.X(2){V.X(n){n+=1 print n} _ {print "bad"}} print n','3\n9\n',''],
  ['variant V{X(number)} match V.X(4){V.X(n){print n}} print n','4\n','Неизвестная переменная'],
  ['variant V{X(number)} print match V.X(2){V.X(a)=>match V.X(4){V.X(b)=>a+b}}','6\n',''],
  ['variant V{X(number)} match V.X(2){V.X(n){match V.X(3){V.X(n){print n}} print n}}','3\n2\n',''],
  ['variant V{X(number)} fn pick(v:V):function{return match v{V.X(n)=>fn(){n+=1 return n}}} a=pick(V.X(3)) b=pick(V.X(6)) print a(),b(),a()','4 7 5\n',''],
  ['variant V{X(number),Y} for item in [V.Y,V.X(3),V.X(4)] {match item {V.Y {continue} V.X(n) {print n break}}} print "ok"','3\nok\n',''],
  ['variant V{X,Y} repeat 5 {match V.X {V.X => {break} V.Y => {print 0}}} print 1','1\n',''],
  ['variant V{X(number),Y} fn value(v:V=V.X(42),n:number=match v{V.X(i)=>i,_=>0}):number{return n} print value(),value(V.Y)','42 0\n',''],
  ['variant Tree{Leaf(number),Pair(Tree,Tree)} fn sum(t:Tree):number{return match t{Tree.Leaf(n)=>n,Tree.Pair(a,b)=>sum(a)+sum(b)}} print sum(Tree.Pair(Tree.Leaf(3),Tree.Leaf(4)))','7\n',''],
  ['record User{name:string} variant V{Found(user:User),Missing} record Box{v:V?} b=Box{v:null} b.v=V.Found(User{name:"Ani"}) print match b.v {V.Found(u)=>u.name,_=>"?"}','Ani\n',''],
  ['variant V{Data(any,string?,function),Empty} print match V.Data([1,2],null,len){V.Data(x,_,f)=>f(x),_=>0}','2\n',''],
  ['variant V{X(number),Y} v=V.X(3) print match (v) { _ => "ok" }','ok\n',''],
  ['variant V{X,Y} print match V.Y { V.X=>0, _=>4 }','4\n',''],
  ['variant=3 match=2 print match print variant','2\n3\n',''],
  ['fn match(x){return x} if match(true){print match(42)}','42\n',''],
  ['variant V{}','','хотя бы один случай'],
  ['variant V{X,X}','','Повтор случая V.X'],
  ['variant V{X(a:number,a:string)}','','Повтор поля V.X.a'],
  ['variant V{X(b:Missing)}','','Неизвестный тип Missing'],
  ['record V{} variant V{A}','','Имя типа уже занято'],
  ['if true {variant V{A}}','','верхнем уровне'],
  ['variant V{A} print V.B','','Неизвестный случай V.B'],
  ['variant V{X(number)} print V.X()','','Не хватает аргументов V.X'],
  ['variant V{X} print V.X(1)','','Лишний аргумент V.X'],
  ['variant V{X(n:number)}\nprint V.X("bad")','','Строка 2. Поле V.X.n — ожидался тип number, получен string'],
  ['variant V{A,B} fn ignored(x:V){return match x{V.A=>1}}','','пропущен случай V.B'],
  ['variant V{A,B} match V.A{V.A{} V.A{}}','','Повтор образца V.A'],
  ['variant V{A} match V.A{V.B{}}','','Неизвестный случай V.B'],
  ['variant V{A} variant W{A} match V.A{V.A{} W.A{}}','','Разные типы вариантов'],
  ['variant V{A} variant W{A} print match W.A{V.A=>1}','','ожидался тип V, получен W'],
  ['variant V{A} record R{} fn f(v:V){} f(R{})','','ожидался тип V, получен R'],
  ['variant V{A,B} print match V.A{_=>0,V.A=>1}','','должен быть последним'],
  ['variant V{X(number)} match V.X(1){V.X{}}','','число полей'],
  ['variant V{X(number,number)} print match V.X(1,2){V.X(a,a)=>a}','','Повтор имени в образце'],
  ['variant V{A} match V.A{}','','Пустой match'],
  ['variant V{A} match 1{V.A{}}','','ожидался тип V, получен number'],
  ['print match "x"{_=>0}','','требуется значение варианта'],
  ['fact=fn(n){if n<2{return 1} return n*fact(n-1)} print fact(5)', '120\n',''],
  ['repeat 2 {f=fn(){repeat 3 {break} return 7} print f() continue}', '7\n7\n',''],
  ['repeat 1 {f=fn(){break}}', '', 'break вне цикла'],
  ['while false {f=fn(){continue}}', '', 'continue вне цикла'],
  ['f=fn(){} return 1', '', 'return вне функции'],
  ['f=fn(a,a){}', '', 'Повтор параметра'],
  ['f=fn(x=1,y){}', '', 'Обязательный параметр'],
  ['f=fn(a){} f()', '', 'Неверное число аргументов'],
  ['f=fn(){} f(1)', '', 'Неверное число аргументов'],
  ['f=fn(x){\n  y=2\n  return x/y + missing\n}\nprint f(1)', '', 'Строка 3. Неизвестная переменная'],
  ['fn apply(f){return f()}\nprint apply(fn(){\n return 1/0\n})', '', 'Строка 3. Деление на ноль'],
  ['f=fn(x){\n  return x+\n}', '', 'Строка 3. Ожидалось выражение'],
  ['f=fn(){return 1}\nprint f()+missing', '', 'Строка 2. Неизвестная переменная'],
  ["fn id(x){return x} print id(id)(len)([1])", "1\n", ""],
  ["fn show(x){print x} a=[[show]] a[0][0](42)", "42\n", ""],
  ["fn f(x){return x} fn g(f){return f([2,3])} print g(len),f(4)", "2 4\n", ""],
  ["a=[len] b=a a[0]=num print b[0]([]),a[0](3)", "0 3\n", ""],
  ["fn sq(x){return x*x} print (sq)(3),sq", "9 <fn sq>\n", ""],
  ["fn f(x){return x} g=f g()", "", "число аргументов"],
  ["n=3 print n()", "", "нельзя вызвать"],
  ["print [1][0](2)", "", "нельзя вызвать"],
  ["print false and missing()", "false\n", ""],
  ["a=[[1]] a[len([])][0]=2 print a", "[[2]]\n", ""],
  ["print sum(3,4) fn sum(a,b){return a+b}", "7\n", ""],
  ['print sum(3),sum(3,4) fn sum(a,b=5){return a+b}', '8 7\n',''],
  ['fn f(a=1,b=a+1,c=a+b){return [a,b,c]} print f(),f(3),f(3,8),f(3,8,4)', '[1, 2, 3] [3, 4, 7] [3, 8, 11] [3, 8, 4]\n',''],
  ['fn f(x="default"){return x} print f(),f(null),f(false),f(0),f("")==""', 'default null false 0 true\n',''],
  ['fn mark(x){print x return x} fn f(a=mark(1),b=mark(a+2)){return b} print f(),f(mark(6)),f(0,null)', '1\n3\n6\n8\n3 8 null\n',''],
  ['fn choice(v=1/0){return v} print choice(0),choice(null)', '0 null\n',''],
  ['fn choice(v=1/0){return v} print choice()', '', 'Деление на ноль'],
  ['price=5 fn cost(n=price){return n} print cost() price=7 print cost()', '5\n7\n',''],
  ['x=50 fn f(x=4,y=x*2){return y} print f(),f(6),x','8 12 50\n',''],
  ['fn tag(name="Ani",record={"name":name,"items":[1,2]}){return record} print tag(),tag("Aram")', '{name: Ani, items: [1, 2]} {name: Aram, items: [1, 2]}\n',''],
  ['fn fresh(a=[]){return a} fn dict(d={}){return d} print fresh()==fresh(),dict()==dict()', 'false false\n',''],
  ['fn sum(n,acc=0){if n==0 {return acc} return sum(n-1,acc+n)} print sum(5),sum(3,7)', '15 13\n',''],
  ['fn inc(x=1){return x+1} fn apply(op=inc){return op()} ops=[inc,apply] print ops[0](),ops[1](),apply(inc)', '2 2 2\n',''],
  ['fn scale(x, n=2){return x*n} fn run(op,x){return op(x)} print run(scale,4),scale(4,3)', '8 12\n',''],
  ['fn a(x=null,y=x==null or x>1){return y} print a(),a(1),a(null,false)','true false false\n',''],
  ['fn f(a,b=1){return a} g=f g()', '', 'Неверное число аргументов'],
  ['fn f(a=1){return a} f(1,2)', '', 'Неверное число аргументов'],
  ['fn f(a=1,b){}', '', 'Обязательный параметр'],
  ['fn f(a=1,a=2){}', '', 'Повтор параметра'],
  ['fn f(a=){}', '', 'Ожидалось выражение'],
  ['fn f(a=a){}', '', 'Значение по умолчанию'],
  ['b=1 fn f(a=b,b=2){}', '', 'Значение по умолчанию'],
  ['fn f(a=1,b=2){} f(,2)', '', 'Ожидалось выражение'],
  ["fn fact(n){if n<=1{return 1} return n*fact(n-1)} print fact(6)", "720\n", ""],
  ["x=1 fn f(){x=x+1 return x} print f(),x", "2 1\n", ""],
  ["fn log(s){print s} log(42) print log(1)", "42\n1\nnull\n", ""],
  ["fn f(){repeat 5 {return 1}} repeat 2 {print f()}", "1\n1\n", ""],
  ['fn edit(a){a[0]="y" return a} x=["x"] print edit(x),x', "[y] [x]\n", ""],
  ["fn f(x){return x} print f()", "", "число аргументов"],
  ["fn f(x,x){}", "", "Повтор"],
  ["fn f(){} fn f(){}", "", "уже определена"],
  ["return 1", "", "вне функции"],
  ["fn f(){return f()} f()", "", "глубина"],
  ["missing()", "", "Неизвестная функция"],
  ["a=[[1,2]] b=a b[0][1]=9 print a,b", "[[1, 2]] [[1, 9]]\n", ""],
  ['a=[] b=append(a,"x") print len(a),b[0],len(b)', "0 x 1\n", ""],
  ['d={} print d,len(d),keys(d),has(d,"x"),getOr(d,"x",9) for k in d {print missing}', '{} 0 [] false 9\n',''],
  ['d={"x":1,"y":2,"x":3,} print len(d),d,d["x"],keys(d)', '2 {x: 3, y: 2} 3 [x, y]\n',''],
  ['d={"":1,"Անի":2,"a":3,"A":4,"a\\x00b":5} print d[""],d["Ա"+"նի"],d["a"],d["A"],d["a\\x00b"]', '1 2 3 4 5\n',''],
  ['d={"z":false,"a":0,"b":""} print has(d,"z"),getOr(d,"z",1),getOr(d,"a",2),getOr(d,"b",3)==""','true false 0 true\n',''],
  ['fn empty(){} d={"nil":empty()} print has(d,"nil"),getOr(d,"nil",1)', 'true null\n',''],
  ['d={"a":1,"b":2} old=d d["a"]=3 d["c"]=4 d=remove(d,"b") d["b"]=5 print old,d,keys(d)', '{a: 1, b: 2} {a: 3, c: 4, b: 5} [a, c, b]\n',''],
  ['d={"x":1} print remove(d,"no")==d,d=={"x":1},remove(d,"x")', 'true false {}\n',''],
  ['fn update(d){d["a"][0]["b"]*=3 return d} d={"a":[{"b":2}]} print update(d)["a"][0]["b"],d["a"][0]["b"]', '6 2\n',''],
  ['fn key(v){print v return v} d={key("x"):key(2)} d[key("x")]+=key(7) print d["x"]', 'x\n2\nx\n7\n9\n',''],
  ['fn add(n){return n+1} f={"inc":add,"test":has} print f["inc"](9),f["test"](f,"inc")','10 true\n',''],
  ['d={"x":1,"y":2} for key in d {print key d=remove(d,key) d["next"]=1} print d', 'x\ny\n{next: 1}\n',''],
  ['d={"a":1,"f":2} d["k"]=3 print d["f"],d["a"],d["k"] for k in {"a":1,"b":2} {if k=="a" {continue} print k break}', '2 1 3\nb\n',''],
  ['print {"x":1}["absent"]', '', 'Ключ не найден'],
  ['d={} d["x"]["y"]=1', '', 'Ключ не найден'],
  ['d={} d["x"]+=1', '', 'Ключ не найден'],
  ['print {42:1}', '', 'Ключ словаря'],
  ['d={} d[false]=1', '', 'Ключ словаря'],
  ['d={} print d[0]', '', 'Ключ словаря'],
  ['print has({},1)', '', 'Ключ словаря'],
  ['print keys([])', '', 'Ожидался словарь'],
  ['print getOr({}, "x")', '', 'Неверное число аргументов'],
  ['print remove({},false)', '', 'Ключ словаря'],
  ['print {"x" 42}', '', 'Ожидалось ":"'],
  ['print {"x":}', '', 'Ожидалось выражение'],
  ["a=[1] a[0]=a print a", "[[1]]\n", ""],
  ["print [true, 2, [3]][2][0]", "3\n", ""],
  ["print [1][-1]", "", "Индекс"],
  ["a=[] a[0]=1", "", "Индекс"],
  ["print [1][0.5]", "", "Индекс"],
  ["print len(2)", "", "массив"],
  ['s="Աя🙂a" print len(s),byteLen(s),s[2],slice(s,1,-1),slice(s,-2),find(s,"a")','4 9 🙂 я🙂 🙂a 3\n',''],
  ['print len("é"),len("é"),len(""),byteLen(""),byteLen("\\xff"),len("a\\x00b")','2 1 0 0 1 3\n',''],
  ['s="a🙂բ" for c in s {s="" if c=="🙂" {continue} print c} for c in "" {print missing}', 'a\nբ\n',''],
  ['print slice("abc",-20,99),slice("x",1)=="",slice([1,2,3],-2),slice([1,2],2,1),slice([],0)', 'abc true [2, 3] [] []\n',''],
  ['print find("abc",""),find("abc","x"),find([],"x"),contains("",""),contains(["a",false],false)', '0 -1 -1 true true\n',''],
  ['print replace("aaaaa","aa","x"),replace("hello","l",""),replace("🙂a🙂","🙂","Ար"),replace("","x","y")==""', 'xxa heo ԱրaԱր true\n',''],
  ['print split("::ab::::cd::","::"),split("a🙂բ",""),len(split("",",")),len(split("",""))','[, ab, , cd, ] [a, 🙂, բ] 1 0\n',''],
  ['print join(["a","","b"],":"),join(["Ա","յ"]),join([],",")=="",join(split("a\\x00b","\\x00"),"/")','a::b Այ true a/b\n',''],
  ['a=[1,null,2,null] print find(a,null),contains(a,"1"),replace(a,null,false),split(a,null),a','1 false [1, false, 2, false] [[1], [2], []] [1, null, 2, null]\n',''],
  ['x=[1] a=[x,[1]] print find(a,x),find(a,[1]),split([],null),replace([],1,2),remove(a,0)','0 -1 [[]] [] [[1]]\n',''],
  ['a=[1,2] b=a a+=[3] print concat(a,[4]),[0]+a,b,concat("ab","c"),remove("a🙂b",1),remove([1],0)', '[1, 2, 3, 4] [0, 1, 2, 3] [1, 2] abc ab []\n',''],
  ['a=[[1]] b=slice(a,0) b[0][0]+=3 print a,b,join(split("a,b",","),"-")','[[1]] [[4]] a-b\n',''],
  ['f=split g=join print g(f("a:b",":"),"/"),type(find)','a/b function\n',''],
  ['print len("\\xff")','','UTF-8'],
  ['print slice("a",1.5)','','целым'],
  ['print byteLen([])','','строку'],
  ['print "🙂"[1]','','Индекс'],
  ['s="xy" s[0]="z"','','неизменяема'],
  ['print remove([0],-1)','','Индекс'],
  ['print remove("",0)','','Индекс'],
  ['print replace("x","","xx")','','непустую'],
  ['print split("x",false)','','строка'],
  ['print concat([1],"x")','','concat'],
  ['print join(["a",1],",")','','строка'],
  ['print slice({},0)','','массив'],
  ['print find("x")','','аргументов'],
  ["print false and missing, true or 1/0, not false", "false true true\n", ""],
  ["print !false || false && false, false && 1/0, 1!=2", "true false true\n", ""],
  ["print false or 2>1 and not (3<4)", "false\n", ""],
  ["print true and 1", "", "true или false"],
  ["print not 0", "", "true или false"],
  ['print num(" 2.5 ")*2', "5\n", ""],
  ['print num("123x")', "", "Некорректное число"],
  ['print null,null==null,null==0,null==false,null=="",null=="null",null!=[]','null true false false false false true\n',''],
  ['fn empty(){} fn stop(){return;} fn explicit(){return null} print empty()==null,stop()==null,explicit()==null','true true true\n',''],
  ['x=null if x==null {x=12} print x for x in [null,1,null] {print type(x)}','12\nnull\nnumber\nnull\n',''],
  ['d={"a":null} print has(d,"a"),getOr(d,"a",1),has(d,"b"),getOr(d,"b",1) d["a"]=0 print d','true null false 1\n{a: 0}\n',''],
  ['print type(2.5),type(false),type(""),type([]),type({}),type(null),type(printType) fn printType(){}','number boolean string array dictionary null function\n',''],
  ['fn apply(f,x){return f(x)} print apply(type,str),apply(str,null)=="null",apply(num,true)','function true 1\n',''],
  ['print type(str(42)),type(num("01")),type(type(true)),type(str(null))','string number string string\n',''],
  ['print num(true),num(false),num(-5),num(" +2.5e1 "),num("0x10")','1 0 -5 25 16\n',''],
  ['print "value="+str(-2.5),str(true)+"!",str(false),str("Միտք"),str("")==""','value=-2.5 true! false Միտք true\n',''],
  ['print str({"x":[null,1.25,false],"nested":{"test":"Привет"}})+"!"','{x: [null, 1.25, false], nested: {test: Привет}}!\n',''],
  ['fn f(){} print str(f),str(num),str("x\\x00y")=="x\\x00y"','<fn f> <fn num> true\n',''],
  ['for x in [0,-0,1.75,0.1+0.2,1e20,1e-20] {print num(str(x))==x}', 'true\n'.repeat(6),''],
  ['if null {print 1}', '', 'Условие'],
  ['null=2','','Ожидалось имя'],
  ['fn f(null){}','','Ожидалось имя'],
  ['for null in [] {}','','Ожидалось имя'],
  ['print type(missing)','','Неизвестная'],
  ['print num(null)','','num ожидает'],
  ['print num([])','','num ожидает'],
  ['print num({})','','num ожидает'],
  ['print num(str)','','num ожидает'],
  ['print num("")','','Некорректное число'],
  ['print num("  ")','','Некорректное число'],
  ['print num("1,5")','','Некорректное число'],
  ['print type()','','Неверное число аргументов'],
  ['print str(1,2)','','Неверное число аргументов'],
];

for (const exe of executables) {
  const tmp = mkdtempSync(join(tmpdir(),'mitq-'));
  const env = {...process.env, MITQ_HOME: join(tmp,'пакеты MITQ'), PATH:''};
  let count=0;
  function run(args,input='',output=null,error='') {
    const p=spawnSync(exe,args,{input,env,encoding:'utf8',timeout:10000});
    if(p.error) throw p.error;
    const context=[args,input.slice(0,100),p.stdout,p.stderr].join('\n');
    assert.equal(p.status,error?1:0,context);
    if(output!==null)assert.equal(p.stdout,output,context);
    if(error)assert.ok(p.stderr.includes(error),context);
    else assert.equal(p.stderr,'',context);
    count++;
  }
  function source(code,out='',error=''){run(['-'],code,out,error)}
  const example=name=>join(root,'examples',name+'.mtq');
  try {
    if(native){
      const programs=cases.map(([code])=>[code,'']);
      programs.push(['print input(),num(input())+1','Իմ անունը\n41\n'],
        ['repeat 3 {repeat 2 {print 3}} repeat 0 {}',''],
        ['fn f(n){if n==0{return false} return true and f(n-1)} print f(5)','']);
      for(const [code,input] of programs){
        const src=join(tmp,'source.mtq');
        const app=join(tmp,'app'+count+(process.platform==='win32'?'.exe':''));
        writeFileSync(src,code);
        const opts={input,encoding:'utf8',env,timeout:10000};
        const expected=spawnSync(exe,[src],opts);
        const build=spawnSync(process.env.MITQ_TEST_COMPILER||exe,['build',src,'-o',app],opts);
        assert.ifError(build.error);
        const actual=build.status===0?spawnSync(app,[],opts):build;
        assert.ifError(actual.error);
        for(const field of ['stdout','stderr','status'])
          assert.equal(actual[field],expected[field],code+'\n'+actual.stderr);
        count++;
      }
      console.log(count,'native/interpreter comparisons passed');
      continue;
    }
    for(const args of cases)source(...args);
    source('// @mitq-compiler\nprint __io("templates")','','Неизвестная функция');
    source('fn identity(x){return x} repeat 24000 {y=identity(7)} print y','7\n');
    run([example('order')],'','Итого со скидкой 324\n');
    run([example('hello')],'','Привет, Мир!\n'+[1,2,3,4,5].map(i=>i+' в квадрате = '+i*i+'\n').join('')+'Готово!\n');
    const file=join(tmp,'тест программы.mtq');
    writeFileSync(file,'\ufeffprint "OK"');
    run([file],'','OK\n');
    writeFileSync(file,'name=input("Имя: ") print name,num(input())+1');
    run([file],'Иван Петров\r\n41\r\n','Имя: Иван Петров 42\n');
    writeFileSync(file,'print input(),input()');
    run([file],'x'.repeat(5000)+'\n','x'.repeat(5000)+' \n');
    run([example('scores')],'Alex\n90\n60\n75\n','Имя: '+'Баллы от 0 до 100: '.repeat(3)+'Alex [90, 60, 75]\nСредний балл 75\n');
    run([example('functions')],'','25\n36\n14\n64\n18\n');
    if(consoleOnly){
      console.log(count,'console checks passed');
      continue;
    }
    const pkg=example('packages/geometry');
    run(['list'],'','');
    source('import geometry','','не установлен');
    run(['install',pkg]);
    run(['install',pkg]);
    run(['list'],'','geometry\n');
    source('import geometry; import geometry fn square(n){return 0} print geometry.distanceSquared(3,4), square(3)','25 0\n');
    source('import geometry op=geometry.square print op(4)','16\n');
    source('geometry.square(2)','','import');
    source('import geometry geometry.none()','','Нет такой');
    source('if false {import geometry}','','верхнем уровне');
    run(['remove','../geometry'],'',null,'Недопустимое');
    run(['install','http://example.org/x.mtq'],'',null,'HTTPS');
    const reserved=join(tmp,'null.mtq');
    writeFileSync(reserved,'fn test(){return null}');
    run(['install',reserved],'',null,'Недопустимое имя пакета');
    const bad=join(tmp,'geometry.mtq');
    writeFileSync(bad,'fn square(x){return 2}');
    run(['install',bad],'',null,'замены');
    writeFileSync(bad,'print "no"');
    run(['install',bad],'',null,'объявления');
    run(['remove','geometry']);
    run(['list'],'','');
    // A local module next to the script wins over the installed package.
    const local=join(tmp,'sum.mtq'), entry=join(tmp,'main.mtq');
    writeFileSync(local,'fn sum(a,b){return a*b}');
    writeFileSync(entry,'import sum print sum.sum(3,4)');
    run([entry],'','12\n');
    run(['install',local]);
    writeFileSync(local,'fn sum(a,b){return a+b}');
    run([entry],'','7\n');
    writeFileSync(local,'fn sum(a,b){return a+b}\nprint sum(1,2)');
    run([entry],'',null,'объявления');
    rmSync(local);
    run([entry],'','12\n');
    run(['remove','sum']);
    run([entry],'',null,'не установлен');
    source('import webview','','не установлен');
    run(['install','webview']);
    run(['install','webview']);
    run(['list'],'','webview 1.0.0\n');
    source('import webview print webview.html','<fn webview.html>\n');
    source('import webview webview.html("a","b",0,500)','','Размер');
    source('import webview webview.url("a","file:///tmp")','','https://');
    source('import webview webview.file("a","no-such-file.html")','','не найден');
    source('import webview webview.html(1)','','заголовок');
    run(['remove','webview']);
    source('import webview','','не установлен');
    console.log(exe, count, 'checks passed');
  } finally {
    rmSync(tmp,{recursive:true,force:true});
  }
}
