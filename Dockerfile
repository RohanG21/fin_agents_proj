FROM node:22
RUN npm i -g @anthropic-ai/claude-code
WORKDIR /work
COPY package*.json ./
RUN npm install
COPY . .
CMD ["npm", "start"]
