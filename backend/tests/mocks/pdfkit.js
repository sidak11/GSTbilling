const { EventEmitter } = require('events');

class MockPdfDocument extends EventEmitter {
  constructor() {
    super();
    this.page = { width: 595.28, height: 841.89 };
    this.y = 40;
  }

  pipe(stream) {
    this._stream = stream;
    return stream;
  }

  font() {
    return this;
  }

  fontSize() {
    return this;
  }

  fillColor() {
    return this;
  }

  strokeColor() {
    return this;
  }

  lineWidth() {
    return this;
  }

  moveTo() {
    return this;
  }

  lineTo() {
    return this;
  }

  rect() {
    return this;
  }

  fill() {
    return this;
  }

  stroke() {
    return this;
  }

  fillAndStroke() {
    return this;
  }

  text() {
    return this;
  }

  moveDown() {
    return this;
  }

  addPage() {
    return this;
  }

  heightOfString() {
    return 12;
  }

  image() {
    return this;
  }

  end() {
    const chunk = Buffer.from('%PDF-1.4 mock');
    this.emit('data', chunk);
    if (this._stream && typeof this._stream.end === 'function') {
      this._stream.end(chunk);
    }
    this.emit('end');
  }
}

module.exports = MockPdfDocument;
