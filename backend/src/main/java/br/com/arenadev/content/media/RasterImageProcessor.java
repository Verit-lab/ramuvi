package br.com.arenadev.content.media;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Iterator;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;

/**
 * Validates and re-encodes raster uploads (v0.13.0 I3, docs/v0.13.0/MEDIA_SECURITY.md).
 *
 * <p>Never trusts extension, declared MIME or file name: the format comes from the signature,
 * dimensions are read from the header BEFORE decoding (decompression bombs), the image is fully
 * decoded and written again, which drops metadata (EXIF/GPS), extra frames and trailing bytes
 * of polyglot files. WebP is decoded (TwelveMonkeys) and stored as PNG, since there is no
 * maintained WebP writer for ImageIO.</p>
 */
@Component
public class RasterImageProcessor {
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};

    static {
        ImageIO.setUseCache(false);
    }

    public record Processed(byte[] bytes, String mimeType, int width, int height) {
    }

    private final long maxBytes;
    private final int maxSide;
    private final long maxPixels;
    /** Bounds decoded pixel memory across concurrent uploads. */
    private final Semaphore decoders = new Semaphore(2);

    public RasterImageProcessor(@Value("${app.media.max-raster-bytes}") long maxBytes,
                                @Value("${app.media.max-raster-side}") int maxSide,
                                @Value("${app.media.max-raster-pixels}") long maxPixels) {
        this.maxBytes = maxBytes;
        this.maxSide = maxSide;
        this.maxPixels = maxPixels;
    }

    public Processed process(byte[] input) {
        if (input == null || input.length == 0) throw invalid("Arquivo de imagem vazio.");
        if (input.length > maxBytes) {
            throw invalid("A imagem excede o limite de " + (maxBytes / (1024 * 1024)) + " MB.");
        }
        String format = detect(input);
        if (format == null) throw invalid("Formato não suportado. Envie PNG, JPEG ou WebP.");

        boolean acquired = false;
        try {
            acquired = decoders.tryAcquire(20, TimeUnit.SECONDS);
            if (!acquired) throw new IllegalStateException("Muitas imagens sendo processadas. Tente novamente.");
            BufferedImage image = decode(input, format);
            String outFormat = format.equals("jpeg") ? "jpeg" : "png";
            byte[] output = encode(image, outFormat);
            if (output.length > maxBytes) {
                throw invalid("A imagem processada ficou grande demais. Reduza a resolução e tente novamente.");
            }
            return new Processed(output, outFormat.equals("jpeg") ? "image/jpeg" : "image/png",
                    image.getWidth(), image.getHeight());
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Processamento da imagem interrompido.");
        } finally {
            if (acquired) decoders.release();
        }
    }

    public static String detect(byte[] bytes) {
        if (startsWith(bytes, PNG, 0)) return "png";
        if (bytes.length >= 3 && (bytes[0] & 0xFF) == 0xFF && (bytes[1] & 0xFF) == 0xD8 && (bytes[2] & 0xFF) == 0xFF) return "jpeg";
        if (bytes.length >= 12 && startsWith(bytes, "RIFF".getBytes(), 0) && startsWith(bytes, "WEBP".getBytes(), 8)) return "webp";
        return null;
    }

    private BufferedImage decode(byte[] input, String format) {
        Iterator<ImageReader> readers = ImageIO.getImageReadersByFormatName(format);
        if (!readers.hasNext()) throw new IllegalStateException("Leitor de imagem " + format + " indisponível.");
        ImageReader reader = readers.next();
        try (ImageInputStream stream = ImageIO.createImageInputStream(new ByteArrayInputStream(input))) {
            reader.setInput(stream, true, true);
            int width = reader.getWidth(0);
            int height = reader.getHeight(0);
            if (width <= 0 || height <= 0 || width > maxSide || height > maxSide
                    || (long) width * height > maxPixels) {
                throw invalid("Dimensões da imagem acima do permitido (máximo " + maxSide + " px por lado e "
                        + (maxPixels / 1_000_000) + " megapixels).");
            }
            // v0.13.1 (review P3-6): the pixel ceiling assumes 4 bytes per pixel. A 16-bit or
            // 64-bit-per-pixel PNG decodes to twice that, so the decoded size is bounded too.
            long decodedBytes = (long) width * height * bytesPerPixel(reader);
            if (decodedBytes > maxPixels * 4) {
                throw invalid("Imagem com profundidade de cor muito alta para estas dimensões. "
                        + "Exporte em 8 bits por canal ou reduza a resolução.");
            }
            BufferedImage image = reader.read(0);
            if (image == null || image.getWidth() != width || image.getHeight() != height) {
                throw invalid("Arquivo de imagem inválido ou corrompido.");
            }
            return image;
        } catch (IllegalArgumentException rejected) {
            throw rejected;
        } catch (IOException | RuntimeException broken) {
            throw invalid("Arquivo de imagem inválido ou corrompido.");
        } finally {
            reader.dispose();
        }
    }

    /** Decoded bytes per pixel from the stream header; unknown layouts count as 8 (worst common case). */
    static int bytesPerPixel(ImageReader reader) throws IOException {
        javax.imageio.ImageTypeSpecifier type = reader.getRawImageType(0);
        if (type == null) {
            java.util.Iterator<javax.imageio.ImageTypeSpecifier> types = reader.getImageTypes(0);
            type = types != null && types.hasNext() ? types.next() : null;
        }
        if (type == null) return 8;
        int bits = 0;
        for (int size : type.getSampleModel(1, 1).getSampleSize()) bits += size;
        return Math.max(1, (bits + 7) / 8);
    }

    private static byte[] encode(BufferedImage source, String format) {
        BufferedImage image = source;
        if (format.equals("jpeg") && source.getType() != BufferedImage.TYPE_INT_RGB) {
            image = new BufferedImage(source.getWidth(), source.getHeight(), BufferedImage.TYPE_INT_RGB);
            Graphics2D graphics = image.createGraphics();
            graphics.drawImage(source, 0, 0, java.awt.Color.WHITE, null);
            graphics.dispose();
        }
        ImageWriter writer = ImageIO.getImageWritersByFormatName(format).next();
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ImageOutputStream out = ImageIO.createImageOutputStream(bytes)) {
            writer.setOutput(out);
            ImageWriteParam param = writer.getDefaultWriteParam();
            if (format.equals("jpeg")) {
                param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
                param.setCompressionQuality(0.9f);
            }
            writer.write(null, new IIOImage(image, null, null), param);
        } catch (IOException error) {
            throw new IllegalStateException("Não foi possível processar a imagem.", error);
        } finally {
            writer.dispose();
        }
        return bytes.toByteArray();
    }

    private static boolean startsWith(byte[] bytes, byte[] prefix, int offset) {
        if (bytes.length < offset + prefix.length) return false;
        for (int i = 0; i < prefix.length; i++) if (bytes[offset + i] != prefix[i]) return false;
        return true;
    }

    private static IllegalArgumentException invalid(String message) {
        return new IllegalArgumentException(message);
    }
}
