FROM node:24-alpine
WORKDIR /app
COPY dist/ ./dist/
COPY rooms.cjs ./
USER node
ENV NODE_ENV=production PORT=4180
EXPOSE 4180
HEALTHCHECK --interval=20s --timeout=4s --start-period=5s --retries=3 \
  CMD ["node","-e","fetch('http://127.0.0.1:4180/healthz').then(async r=>{if(!r.ok||(await r.json()).mode!=='internet')process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["node","rooms.cjs"]
