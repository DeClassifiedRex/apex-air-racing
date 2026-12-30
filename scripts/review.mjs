import { createServer } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const out = 'test-results'
mkdirSync(out,{recursive:true})
const server = await createServer({
  server:{host:'127.0.0.1',port:5188,strictPort:true},
  plugins:[{name:'flight-review',configureServer(s){
    s.middlewares.use('/capture',async(req,res)=>{
      const name=req.url.slice(1)
      if(req.method!=='POST'||!/^((before|after|tune|pass|check|final)-[a-z0-9-]+|preview-[a-z]+)\.(jpg|json|webp)$/.test(name)){
        res.statusCode=400
        return res.end()
      }
      const chunks=[]
      for await(const chunk of req)chunks.push(chunk)
      const data=Buffer.concat(chunks)
      if(data.length>8e6){res.statusCode=413;return res.end()}
      writeFileSync(join(name.startsWith('preview-')?'public/world':out,name),data)
      res.end('ok')
    })
  }}]
})
await server.listen()
server.printUrls()
