// Excel хранит лист, оформление и рисунки в отдельных файлах внутри ZIP.
// Всё собирается в браузере из готовой оценки, без ключа и запросов к API.
// В rows передаём группы в порядке показа, в pictures — миниатюры PNG по имени.
async function createInventoryWorkbook(rows, failedAccounts, pictures = new Map(), signal) {
  const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const sheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const drawing = 'http://schemas.openxmlformats.org/drawingml/2006';
  const content = 'application/vnd.openxmlformats-officedocument.';
  const files = new Map();

  // На больших инвентарях оставляем браузеру время на нажатия и отрисовку.
  async function yieldToBrowser() {
    await new Promise(resolve => setTimeout(resolve, 0));
    signal?.throwIfAborted();
  }

  // Используем текстовые ячейки даже для названий, начинающихся со знака "=".
  // Экранируем также последовательности _xNNNN_, которые Excel читает как символ.
  function escapeText(text) {
    return text.replace(/_(?=x[\da-f]{4}_)/gi, '_x005F_')
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  }

  function relationships(path, links) {
    files.set(path, '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      links.map(([type, target], i) =>
        `<Relationship Id="rId${i + 1}" Type="${office}/${type}" Target="${target}"/>`
      ).join('') + '</Relationships>');
  }

  // Шапка и две цветные полосы используют те же ширины, высоты и цвета, что и мини-апп.
  function styles() {
    const formats = [];
    function style(align, fill = 0, number = 0) {
      formats.push(`<xf numFmtId="${number}" fontId="${fill ? 1 : 0}" fillId="${fill}" borderId="0" xfId="0"
        applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1">
        <alignment horizontal="${align}" vertical="center" wrapText="${align === 'left' ? 1 : 0}"/></xf>`);
      return formats.length - 1;
    }
    function band(fill) {
      const text = style('left', fill);
      return [text, text, text, style('right', fill, 3), style('right', fill, 164)];
    }
    style('general');
    const header = Array(5).fill(style('center', 2));
    const money = style('right', 0, 164);
    const item = [0, style('left'), money, style('right', 0, 3), money];
    const total = band(3), notice = band(4);
    const fills = ['E7DDF8', 'DDF4DC', 'F3EFE7'].map(color =>
      `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`
    );
    files.set('xl/styles.xml', `<styleSheet xmlns="${sheet}">
      <numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.000"/></numFmts>
      <fonts count="2">${['', '<b/>'].map(weight =>
        `<font>${weight}<sz val="11"/><color rgb="FF32273D"/><name val="Calibri"/></font>`).join('')}</fonts>
      <fills count="5"><fill><patternFill patternType="none"/></fill>
        <fill><patternFill patternType="gray125"/></fill>${fills.join('')}</fills>
      <borders count="1"><border/></borders>
      <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
      <cellXfs count="${formats.length}">${formats.join('')}</cellXfs>
      <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
    </styleSheet>`);
    return { header, item, total, notice };
  }

  const format = styles();
  const lines = [], anchors = [], imageIds = new Map();
  let row = 0, top = 0;

  function addRow(height, values, styles) {
    row++;
    const cells = values.map((value, col) => {
      const address = 'ABCDE'[col] + row;
      const cell = `<c r="${address}" s="${styles[col]}"`;
      if (value == null) return cell + '/>';
      if (typeof value === 'number') return cell + `><v>${value}</v></c>`;
      return cell + ` t="inlineStr"><is><t xml:space="preserve">${escapeText(value)}</t></is></c>`;
    });
    lines.push(`<row r="${row}" ht="${height}" customHeight="1">${cells.join('')}</row>`);
    top += height;
  }

  // Якоря Excel отсчитываются от ячейки, а Quick Look использует координаты
  // от начала листа. Для обоих задаём одинаковую позицию в единицах EMU.
  function addPicture(name) {
    const png = pictures.get(name);
    if (!png?.length) return;
    if (!imageIds.has(name)) {
      const id = imageIds.size + 1;
      files.set(`xl/media/image${id}.png`, png);
      imageIds.set(name, id);
    }
    const pixel = 9525, point = 12700;
    const x = 28 * pixel, y = 12 * pixel;
    const width = 54 * pixel, height = Math.round(32.4 * pixel);
    const id = anchors.length + 1;
    const position = (left, offset) => `<xdr:col>0</xdr:col><xdr:colOff>${left}</xdr:colOff>
      <xdr:row>${row}</xdr:row><xdr:rowOff>${offset}</xdr:rowOff>`;
    anchors.push(`<xdr:twoCellAnchor>
      <xdr:from>${position(x, y)}</xdr:from><xdr:to>${position(x + width, y + height)}</xdr:to>
      <xdr:pic>
        <xdr:nvPicPr><xdr:cNvPr id="${id}" name="Item ${id}" descr="${escapeText(name)}"/>
          <xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>
        <xdr:blipFill><a:blip r:embed="rId${imageIds.get(name)}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
        <xdr:spPr><a:xfrm><a:off x="${x}" y="${top * point + y}"/><a:ext cx="${width}" cy="${height}"/></a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>
      </xdr:pic><xdr:clientData/>
    </xdr:twoCellAnchor>`);
  }

  // Считаем в целых тысячных USDT. В ячейках остаются числа для формул Excel.
  const selected = [], unavailable = [];
  let quantity = 0, amount = 0;
  signal?.throwIfAborted();
  for (const item of rows) {
    const { quantity: count, usdt_millis: price } = item;
    if (!Number.isSafeInteger(count) || count <= 0 || !Number.isSafeInteger(price) || price < 0) {
      throw new RangeError('Некорректная цена или количество');
    }
    if (price > 0) {
      selected.push(item);
      quantity += count;
      amount += price * count;
    } else {
      unavailable.push(item);
    }
  }
  if (amount > 999_999_999_999_999) throw new RangeError('Сумма превышает точность Excel');
  addRow(26, [null, 'К выплате', null, quantity, amount / 1000], format.total);
  if (failedAccounts) addRow(26, [null, 'Инвентарей с ошибкой загрузки', null, failedAccounts, null], format.notice);
  addRow(24, ['Картинка', 'Название', 'Цена за шт., USDT', 'Количество', 'Сумма, USDT'], format.header);
  const frozen = row;
  for (const section of [selected, unavailable]) {
    if (!section.length) continue;
    if (section === unavailable) {
      if (selected.length) {
        row += 2;
        top += 2 * 15;
      }
      addRow(26, [null, 'Не скупаем', null, null, null], format.notice);
    }
    for (const { name, quantity, usdt_millis: price } of section) {
      if (row % 500 === 0) await yieldToBrowser();
      addPicture(name);
      addRow(42, [null, name, price ? price / 1000 : null, quantity, price ? quantity * price / 1000 : null], format.item);
    }
  }

  if (anchors.length) {
    relationships('xl/worksheets/_rels/sheet1.xml.rels', [['drawing', '../drawings/drawing1.xml']]);
    relationships('xl/drawings/_rels/drawing1.xml.rels',
      [...imageIds.values()].map(id => ['image', `../media/image${id}.png`]));
    files.set('xl/drawings/drawing1.xml', `<xdr:wsDr xmlns:xdr="${drawing}/spreadsheetDrawing"
      xmlns:a="${drawing}/main" xmlns:r="${office}">${anchors.join('')}</xdr:wsDr>`);
  }
  files.set('xl/worksheets/sheet1.xml', `<worksheet xmlns="${sheet}" xmlns:r="${office}">
    <dimension ref="A1:E${row}"/>
    <sheetViews><sheetView workbookViewId="0">
      <pane ySplit="${frozen}" topLeftCell="A${frozen + 1}" activePane="bottomLeft" state="frozen"/>
    </sheetView></sheetViews>
    <sheetFormatPr defaultRowHeight="15"/>
    <cols>${[15, 64, 24, 17, 22].map((width, i) =>
      `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('')}</cols>
    <sheetData>${lines.join('')}</sheetData>
    ${anchors.length ? '<drawing r:id="rId1"/>' : ''}
  </worksheet>`);
  files.set('xl/workbook.xml', `<workbook xmlns="${sheet}" xmlns:r="${office}">
    <sheets><sheet name="Инвентарь" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  relationships('_rels/.rels', [['officeDocument', 'xl/workbook.xml']]);
  relationships('xl/_rels/workbook.xml.rels', [['worksheet', 'worksheets/sheet1.xml'], ['styles', 'styles.xml']]);
  files.set('[Content_Types].xml', `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>
    <Override PartName="/xl/workbook.xml" ContentType="${content}spreadsheetml.sheet.main+xml"/>
    <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${content}spreadsheetml.worksheet+xml"/>
    <Override PartName="/xl/styles.xml" ContentType="${content}spreadsheetml.styles+xml"/>
    ${anchors.length ? `<Override PartName="/xl/drawings/drawing1.xml" ContentType="${content}drawing+xml"/>` : ''}
  </Types>`);

  // ZIP без внешней библиотеки. PNG уже сжаты. Для XML используем Deflate,
  // если браузер его поддерживает. Несжатые записи тоже читаются в Excel.
  const encoder = new TextEncoder();
  const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
    for (let i = 0; i < 8; i++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
    return value;
  });
  const parts = [], directory = [];
  let offset = 0, directorySize = 0, batchBytes = 0;
  for (const [path, data] of files) {
    signal?.throwIfAborted();
    const name = encoder.encode(path);
    const xml = typeof data === 'string';
    const bytes = xml ? encoder.encode(data) : data;
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 255];
    let packed = bytes;
    if (xml && bytes.length > 1024 && typeof CompressionStream === 'function') {
      let compressor;
      try { compressor = new CompressionStream('deflate-raw'); } catch { /* Нет поддержки raw Deflate. */ }
      if (compressor) {
        const stream = new Blob([bytes]).stream().pipeThrough(compressor, { signal });
        packed = new Uint8Array(await new Response(stream).arrayBuffer());
      }
    }

    // Заголовок записи и копия её метаданных в центральном каталоге ZIP.
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(8, bytes === packed ? 0 : 8, true);
    local.setUint16(12, 33, true); // 01.01.1980, первая допустимая дата ZIP
    local.setUint32(14, crc ^ 0xffffffff, true);
    local.setUint32(18, packed.length, true);
    local.setUint32(22, bytes.length, true);
    local.setUint16(26, name.length, true);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(local.buffer, 4));
    entry.setUint32(42, offset, true);
    parts.push(local, name, packed);
    directory.push(entry, name);
    offset += local.byteLength + name.length + packed.length;
    directorySize += entry.byteLength + name.length;
    batchBytes += bytes.length;
    if (batchBytes >= 1024 * 1024) {
      await yieldToBrowser();
      batchBytes = 0;
    }
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.size, true);
  end.setUint16(10, files.size, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end], { type: content + 'spreadsheetml.sheet' });
}
