package br.com.arenadev.content.media;

import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Base64;
import java.util.zip.CRC32;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Synthetic hostile fixtures for v0.13.0 I3 (docs/v0.13.0/MEDIA_SECURITY.md §2). */
class RasterImageProcessorTest {
    private final RasterImageProcessor processor = new RasterImageProcessor(10L * 1024 * 1024, 8192, 40_000_000L);

    private static byte[] image(String format, int width, int height, int type) throws Exception {
        BufferedImage image = new BufferedImage(width, height, type);
        image.setRGB(0, 0, 0xFF336699);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        assertThat(ImageIO.write(image, format, out)).isTrue();
        return out.toByteArray();
    }

    @Test
    void pngAndJpegAreDecodedAndReencoded() throws Exception {
        var png = processor.process(image("png", 40, 20, BufferedImage.TYPE_INT_ARGB));
        assertThat(png.mimeType()).isEqualTo("image/png");
        assertThat(png.width()).isEqualTo(40);
        assertThat(png.height()).isEqualTo(20);
        assertThat(ImageIO.read(new ByteArrayInputStream(png.bytes()))).isNotNull();

        var jpeg = processor.process(image("jpeg", 30, 30, BufferedImage.TYPE_INT_RGB));
        assertThat(jpeg.mimeType()).isEqualTo("image/jpeg");
        assertThat(RasterImageProcessor.detect(jpeg.bytes())).isEqualTo("jpeg");
    }

    @Test
    void webpIsDecodedAndStoredAsPng() {
        // 1x1 lossless WebP.
        byte[] webp = Base64.getDecoder().decode("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==");
        var processed = processor.process(webp);
        assertThat(processed.mimeType()).isEqualTo("image/png");
        assertThat(processed.width()).isEqualTo(1);
        assertThat(RasterImageProcessor.detect(processed.bytes())).isEqualTo("png");
    }

    @Test
    void polyglotTrailingPayloadIsDropped() throws Exception {
        byte[] png = image("png", 8, 8, BufferedImage.TYPE_INT_ARGB);
        byte[] payload = "<html><script>alert(1)</script></html>PK\u0003\u0004".getBytes(StandardCharsets.UTF_8);
        byte[] polyglot = Arrays.copyOf(png, png.length + payload.length);
        System.arraycopy(payload, 0, polyglot, png.length, payload.length);
        var processed = processor.process(polyglot);
        assertThat(new String(processed.bytes(), StandardCharsets.ISO_8859_1)).doesNotContain("<script>", "PK\u0003\u0004");
    }

    @Test
    void exifMetadataIsStrippedFromJpeg() throws Exception {
        byte[] jpeg = image("jpeg", 16, 16, BufferedImage.TYPE_INT_RGB);
        byte[] exifBody = "Exif\0\0GPS-SECRET-LOCATION".getBytes(StandardCharsets.ISO_8859_1);
        ByteBuffer app1 = ByteBuffer.allocate(4 + exifBody.length);
        app1.put((byte) 0xFF).put((byte) 0xE1).putShort((short) (exifBody.length + 2)).put(exifBody);
        byte[] withExif = new byte[jpeg.length + app1.capacity()];
        System.arraycopy(jpeg, 0, withExif, 0, 2);
        System.arraycopy(app1.array(), 0, withExif, 2, app1.capacity());
        System.arraycopy(jpeg, 2, withExif, 2 + app1.capacity(), jpeg.length - 2);
        assertThat(new String(withExif, StandardCharsets.ISO_8859_1)).contains("GPS-SECRET");

        var processed = processor.process(withExif);
        assertThat(new String(processed.bytes(), StandardCharsets.ISO_8859_1)).doesNotContain("GPS-SECRET", "Exif");
    }

    @Test
    void decompressionBombIsRejectedFromTheHeaderBeforeDecoding() {
        assertThatThrownBy(() -> processor.process(pngHeaderOnly(100_000, 100_000)))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("Dimensões");
        assertThatThrownBy(() -> processor.process(pngHeaderOnly(8000, 8000)))
                .as("64 MP within the side limit but above the pixel limit")
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("megapixels");
    }

    @Test
    void disguisedTruncatedAndOversizedFilesAreRejected() throws Exception {
        byte[] html = "<svg onload=alert(1)>".getBytes(StandardCharsets.UTF_8);
        assertThatThrownBy(() -> processor.process(html)).hasMessageContaining("Formato não suportado");
        assertThatThrownBy(() -> processor.process("GIF89a....".getBytes(StandardCharsets.US_ASCII)))
                .hasMessageContaining("Formato não suportado");

        byte[] png = image("png", 64, 64, BufferedImage.TYPE_INT_ARGB);
        assertThatThrownBy(() -> processor.process(Arrays.copyOf(png, png.length / 2)))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("inválido ou corrompido");
        assertThatThrownBy(() -> processor.process(new byte[0])).isInstanceOf(IllegalArgumentException.class);

        var small = new RasterImageProcessor(100, 8192, 40_000_000L);
        assertThatThrownBy(() -> small.process(png)).hasMessageContaining("excede o limite");
    }

    /** PNG signature + a valid IHDR declaring the given size, with no image data. */
    private static byte[] pngHeaderOnly(int width, int height) {
        ByteBuffer ihdr = ByteBuffer.allocate(17);
        ihdr.put("IHDR".getBytes(StandardCharsets.US_ASCII)).putInt(width).putInt(height)
                .put((byte) 8).put((byte) 6).put((byte) 0).put((byte) 0).put((byte) 0);
        CRC32 crc = new CRC32();
        crc.update(ihdr.array());
        ByteBuffer png = ByteBuffer.allocate(8 + 4 + 17 + 4);
        png.put(new byte[] {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'})
                .putInt(13).put(ihdr.array()).putInt((int) crc.getValue());
        return png.array();
    }

    @Test
    void sixteenBitImagesAreBoundedByDecodedMemoryNotOnlyByPixelCount() throws Exception {
        // 1 000-pixel budget = 4 000 decoded bytes. 30×30 = 900 px fits the pixel count, but
        // 16-bit RGBA needs 8 bytes per pixel (7 200 bytes) and is refused; 8-bit RGBA (3 600) passes.
        RasterImageProcessor small = new RasterImageProcessor(10L * 1024 * 1024, 8192, 1_000L);
        assertThat(small.process(png(new java.awt.image.BufferedImage(30, 30, java.awt.image.BufferedImage.TYPE_INT_ARGB))).bytes()).isNotEmpty();
        assertThatThrownBy(() -> small.process(png(sixteenBitRgba(30, 30))))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("profundidade de cor");
    }

    private static byte[] png(java.awt.image.BufferedImage image) throws Exception {
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(image, "png", out);
        return out.toByteArray();
    }

    private static java.awt.image.BufferedImage sixteenBitRgba(int width, int height) {
        var colorModel = new java.awt.image.ComponentColorModel(java.awt.color.ColorSpace.getInstance(java.awt.color.ColorSpace.CS_sRGB),
                new int[] {16, 16, 16, 16}, true, false, java.awt.Transparency.TRANSLUCENT, java.awt.image.DataBuffer.TYPE_USHORT);
        var raster = colorModel.createCompatibleWritableRaster(width, height);
        return new java.awt.image.BufferedImage(colorModel, raster, false, null);
    }
}
