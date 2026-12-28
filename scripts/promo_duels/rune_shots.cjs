const center=[13.7525,7.2525,2.8964]
function face(name,kind,at,n,eye,fov){
 return {run:'rune',name,kind,at,n,speed:1,eye,look:center,fov,ease:.25,aim:[0,0,0],halo:1,blur:0}
}
module.exports=[
 face('runeStart','film',.3,150,[[10.1,11.29],[5.88,5.12],[2.42,2.94]],45),
 face('runeMarks','film',2.8,159,[[11.3,12.08],[5.12,4.85],[2.95,3.33]],43),
 face('runeActive','cast',5.45,171,[[11,10.74],[4.66,4.28],[2.84,2.61]],46),
]
