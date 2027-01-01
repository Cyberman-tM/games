// Creates a QR code in the browser, so that no room code goes to another service.
// It covers what links need: bytes, error correction level M and the versions 1 to 6 (up to 106 characters).

// For each version: data bytes per block, number of blocks, error correction bytes per block.
const QR_VERSIONS = [
  [16, 1, 10],
  [28, 1, 16],
  [44, 1, 26],
  [32, 2, 18],
  [43, 2, 24],
  [27, 4, 16]
];

const QR_MASKS = [
  (row, column) => (row + column) % 2 === 0,
  row => row % 2 === 0,
  (row, column) => column % 3 === 0,
  (row, column) => (row + column) % 3 === 0,
  (row, column) => (Math.floor(row / 2) + Math.floor(column / 3)) % 2 === 0,
  (row, column) => (row * column) % 2 + (row * column) % 3 === 0,
  (row, column) => ((row * column) % 2 + (row * column) % 3) % 2 === 0,
  (row, column) => ((row + column) % 2 + (row * column) % 3) % 2 === 0
];

// Multiplication in the number field that QR codes calculate with.
function qrMultiply(left, right) {
  let product = 0;
  for (let bit = 7; bit >= 0; bit--) {
    product = (product << 1) ^ ((product >> 7) * 0x11d);
    if ((right >> bit) & 1) product ^= left;
  }
  return product;
}

function qrErrorCorrection(data, length) {
  let divisor = [1];
  let root = 1;
  for (let index = 0; index < length; index++) {
    const next = [...divisor, 0];
    divisor.forEach((value, position) => {next[position + 1] ^= qrMultiply(value, root);});
    divisor = next;
    root = qrMultiply(root, 2);
  }
  const rest = Array(length).fill(0);
  for (const value of data) {
    const factor = value ^ rest.shift();
    rest.push(0);
    rest.forEach((_, position) => {rest[position] ^= qrMultiply(divisor[position + 1], factor);});
  }
  return rest;
}

// The text with its length and padding, followed by the error correction. The blocks are interleaved.
function qrCodewords(bytes, [blockSize, blockCount, correctionSize]) {
  const capacity = blockSize * blockCount;
  const bits = ['0100', bytes.length.toString(2).padStart(8, '0')];
  for (const byte of bytes) bits.push(byte.toString(2).padStart(8, '0'));
  bits.push('0000');
  const data = bits.join('').match(/.{8}/g).map(value => parseInt(value, 2));
  for (let index = 0; data.length < capacity; index++) data.push(index % 2 ? 0x11 : 0xec);
  const blocks = Array.from({length: blockCount}, (_, index) =>
    data.slice(index * blockSize, (index + 1) * blockSize));
  const corrections = blocks.map(block => qrErrorCorrection(block, correctionSize));
  const interleave = (lists, length) => Array.from({length}, (_, index) => lists.map(list => list[index])).flat();
  return [...interleave(blocks, blockSize), ...interleave(corrections, correctionSize)];
}

// The fixed patterns. Everything that is still null afterwards belongs to the data.
function qrPatterns(version) {
  const size = 17 + 4 * version;
  const modules = Array.from({length: size}, () => Array(size).fill(null));
  const square = (centerRow, centerColumn, radius, isDark) => {
    for (let row = -radius; row <= radius; row++) {
      for (let column = -radius; column <= radius; column++) {
        const line = modules[centerRow + row];
        if (line?.[centerColumn + column] === undefined) continue;
        line[centerColumn + column] = isDark(Math.max(Math.abs(row), Math.abs(column)));
      }
    }
  };
  for (const [row, column] of [[3, 3], [3, size - 4], [size - 4, 3]])
    square(row, column, 4, distance => distance !== 2 && distance !== 4);
  if (version > 1) square(size - 7, size - 7, 2, distance => distance !== 1);
  for (let index = 8; index < size - 8; index++)
    modules[6][index] = modules[index][6] = index % 2 === 0;
  return modules;
}

// Tells the reader the mask and the error correction level, twice.
function qrAddFormat(modules, mask) {
  const size = modules.length;
  let rest = mask << 10;
  for (let bit = 14; bit >= 10; bit--) if ((rest >> bit) & 1) rest ^= 0x537 << (bit - 10);
  const format = ((mask << 10) | rest) ^ 0x5412;
  for (let index = 0; index < 15; index++) {
    const isDark = Boolean((format >> index) & 1);
    const row = index < 6 ? index : index < 8 ? index + 1 : size - 15 + index;
    const column = index < 8 ? size - 1 - index : index === 8 ? 7 : 14 - index;
    modules[row][8] = isDark;
    modules[8][column] = isDark;
  }
  modules[size - 8][8] = true;
}

// In columns of two from right to left, alternately upwards and downwards.
function qrAddData(modules, codewords, mask) {
  const size = modules.length;
  const bits = codewords.map(value => value.toString(2).padStart(8, '0')).join('');
  let position = 0;
  let upwards = true;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    for (let step = 0; step < size; step++) {
      const row = upwards ? size - 1 - step : step;
      for (const column of [right, right - 1]) {
        if (modules[row][column] !== null) continue;
        modules[row][column] = (bits[position++] === '1') !== QR_MASKS[mask](row, column);
      }
    }
    upwards = !upwards;
  }
}

// Counts what makes a code hard to read: long lines, areas, shapes like the corner patterns, uneven brightness.
function qrPenalty(modules) {
  const size = modules.length;
  const rows = modules.map(line => line.map(Number).join(''));
  const columns = rows.map((_, index) => rows.map(line => line[index]).join(''));
  let penalty = 0;
  for (const line of [...rows, ...columns]) {
    for (const run of line.match(/0{5,}|1{5,}/g) ?? []) penalty += run.length - 2;
    penalty += 40 * (line.match(/(?=10111010000|00001011101)/g) ?? []).length;
  }
  for (let row = 1; row < size; row++) {
    for (let column = 1; column < size; column++) {
      const area = rows[row - 1].slice(column - 1, column + 1) + rows[row].slice(column - 1, column + 1);
      if (area === '0000' || area === '1111') penalty += 3;
    }
  }
  const dark = rows.join('').replaceAll('0', '').length / (size * size);
  return penalty + 10 * Math.floor(Math.abs(dark - 0.5) * 20);
}

// The rows of the code, true is dark. Without a mask the best one is taken.
function qrModules(text, mask = null) {
  const bytes = [...new TextEncoder().encode(text)];
  const index = QR_VERSIONS.findIndex(([blockSize, blockCount]) => bytes.length + 2 <= blockSize * blockCount);
  if (index < 0) throw new Error('qr_text_too_long');
  const codewords = qrCodewords(bytes, QR_VERSIONS[index]);
  const draw = currentMask => {
    const modules = qrPatterns(index + 1);
    qrAddFormat(modules, currentMask);
    qrAddData(modules, codewords, currentMask);
    return modules;
  };
  if (mask !== null) return draw(mask);
  return QR_MASKS.map((_, currentMask) => draw(currentMask))
    .map(modules => ({modules, penalty: qrPenalty(modules)}))
    .reduce((best, candidate) => candidate.penalty < best.penalty ? candidate : best)
    .modules;
}

// A PNG of about 1000 pixels as a data URL, with the white margin that readers need.
function qrImage(text) {
  const margin = 4;
  const modules = qrModules(text);
  const scale = Math.ceil(1000 / (modules.length + 2 * margin));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = (modules.length + 2 * margin) * scale;
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#000';
  modules.forEach((line, row) => line.forEach((isDark, column) => {
    if (isDark) context.fillRect((column + margin) * scale, (row + margin) * scale, scale, scale);
  }));
  return canvas.toDataURL('image/png');
}
