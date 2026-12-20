// Copyright (c) 2015 Anatoly Ikorsky

#include "tiff_multipage.h"

#include <cstdint>
#include <memory>
#include <string>
#include <tiffio.h>

namespace {

using TiffHandle = std::unique_ptr<TIFF, decltype(&TIFFClose)>;

bool SetRequiredFields(TIFF* output,
                       uint32_t width,
                       uint32_t length,
                       uint16_t bits_per_sample,
                       uint16_t samples_per_pixel,
                       uint16_t sample_format,
                       uint16_t planar_config,
                       uint16_t photometric,
                       uint16_t orientation,
                       uint32_t page_number) {
    return TIFFSetField(output, TIFFTAG_COMPRESSION, COMPRESSION_LZW) == 1 &&
           TIFFSetField(output, TIFFTAG_IMAGEWIDTH, width) == 1 &&
           TIFFSetField(output, TIFFTAG_IMAGELENGTH, length) == 1 &&
           TIFFSetField(output, TIFFTAG_BITSPERSAMPLE, bits_per_sample) == 1 &&
           TIFFSetField(output, TIFFTAG_SAMPLESPERPIXEL, samples_per_pixel) == 1 &&
           TIFFSetField(output, TIFFTAG_SAMPLEFORMAT, sample_format) == 1 &&
           TIFFSetField(output, TIFFTAG_PLANARCONFIG, planar_config) == 1 &&
           TIFFSetField(output, TIFFTAG_PHOTOMETRIC, photometric) == 1 &&
           TIFFSetField(output, TIFFTAG_ORIENTATION, orientation) == 1 &&
           TIFFSetField(output, TIFFTAG_SUBFILETYPE, FILETYPE_PAGE) == 1 &&
           TIFFSetField(output, TIFFTAG_PAGENUMBER, page_number, page_number + 1) == 1;
}

}  // namespace

std::string JoinTiff(const std::string& output_name,
                     const std::vector<std::string>& input_names) {
    TiffHandle output(TIFFOpen(output_name.c_str(), "w"), &TIFFClose);
    if (!output) {
        return "Could not open output file: " + output_name;
    }

    uint32_t page_number = 0;
    for (const std::string& input_name : input_names) {
        TiffHandle input(TIFFOpen(input_name.c_str(), "r"), &TIFFClose);
        if (!input) {
            return "Could not open input file: " + input_name;
        }

        int read_status = 0;
        do {
            uint32_t width = 0;
            uint32_t length = 0;
            uint16_t bits_per_sample = 0;
            uint16_t samples_per_pixel = 0;
            uint16_t sample_format = 0;
            uint16_t planar_config = 0;
            uint16_t photometric = 0;
            uint16_t orientation = 0;

            if (TIFFGetField(input.get(), TIFFTAG_IMAGEWIDTH, &width) != 1 ||
                TIFFGetField(input.get(), TIFFTAG_IMAGELENGTH, &length) != 1 ||
                TIFFGetFieldDefaulted(input.get(), TIFFTAG_BITSPERSAMPLE,
                                      &bits_per_sample) != 1 ||
                TIFFGetFieldDefaulted(input.get(), TIFFTAG_SAMPLESPERPIXEL,
                                      &samples_per_pixel) != 1 ||
                TIFFGetFieldDefaulted(input.get(), TIFFTAG_SAMPLEFORMAT,
                                      &sample_format) != 1 ||
                TIFFGetFieldDefaulted(input.get(), TIFFTAG_PLANARCONFIG,
                                      &planar_config) != 1 ||
                TIFFGetFieldDefaulted(input.get(), TIFFTAG_PHOTOMETRIC,
                                      &photometric) != 1 ||
                TIFFGetFieldDefaulted(input.get(), TIFFTAG_ORIENTATION,
                                      &orientation) != 1) {
                return "Could not read required TIFF tags: " + input_name;
            }

            const tmsize_t scanline_size = TIFFScanlineSize(input.get());
            if (scanline_size <= 0) {
                return "Invalid TIFF scanline size: " + input_name;
            }
            if (!SetRequiredFields(output.get(), width, length, bits_per_sample,
                                   samples_per_pixel, sample_format, planar_config,
                                   photometric, orientation, page_number)) {
                return "Could not set TIFF tags for page " +
                       std::to_string(page_number);
            }

            if (photometric == PHOTOMETRIC_PALETTE) {
                uint16_t* red = nullptr;
                uint16_t* green = nullptr;
                uint16_t* blue = nullptr;
                if (TIFFGetField(input.get(), TIFFTAG_COLORMAP,
                                 &red, &green, &blue) != 1) {
                    return "Could not read TIFF color map from: " + input_name;
                }
                if (TIFFSetField(output.get(), TIFFTAG_COLORMAP,
                                 red, green, blue) != 1) {
                    return "Could not set TIFF color map for page " +
                           std::to_string(page_number);
                }
            }

            std::unique_ptr<unsigned char, decltype(&_TIFFfree)> buffer(
                static_cast<unsigned char*>(_TIFFmalloc(scanline_size)), &_TIFFfree);
            if (!buffer) {
                return "Could not allocate TIFF scanline buffer";
            }

            const uint16_t planes =
                planar_config == PLANARCONFIG_SEPARATE ? samples_per_pixel : 1;
            for (uint16_t plane = 0; plane < planes; ++plane) {
                for (uint32_t row = 0; row < length; ++row) {
                    if (TIFFReadScanline(input.get(), buffer.get(), row, plane) < 0) {
                        return "Could not read scanline from: " + input_name;
                    }
                    if (TIFFWriteScanline(output.get(), buffer.get(), row, plane) < 0) {
                        return "Could not write scanline for page " +
                               std::to_string(page_number);
                    }
                }
            }

            if (TIFFWriteDirectory(output.get()) != 1) {
                return "Could not write TIFF directory for page " +
                       std::to_string(page_number);
            }
            ++page_number;
            read_status = TIFFReadDirectory(input.get());
        } while (read_status == 1);

        if (read_status == 0 && TIFFCurrentDirOffset(input.get()) != 0) {
            return "Could not read TIFF directory in: " + input_name;
        }
    }

    return "";
}
