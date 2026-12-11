FROM node:22
RUN npm i -g @anthropic-ai/claude-code
WORKDIR /work
CMD ["sleep", "infinity"]
