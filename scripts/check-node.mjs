const major = Number(process.versions.node.split('.')[0]);
if (major < 24) {
  console.error('O BioElo precisa do Node.js 24 LTS ou superior. Atualize o Node.js em https://nodejs.org/.');
  process.exit(1);
}

