FROM node:22
RUN npm i -g @anthropic-ai/claude-code
WORKDIR /work
COPY package*.json ./
RUN ls -la
RUN npm install
COPY fin_agents_proj/ ./
CMD ["npm", "start"]
