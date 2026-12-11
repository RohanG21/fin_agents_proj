FROM node:22
RUN npm i -g @anthropic-ai/claude-code
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . . 
CMD ["sh", "-c", "echo VERSION2; pwd; ls -la; npm start"]
