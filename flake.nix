{
  description = "TypstDocs development environment";

  inputs.nixpkgs.url = "https://channels.nixos.org/nixos-26.11/nixexprs.tar.zst";

  outputs = { nixpkgs, ... }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "aarch64-darwin" ];
    in {
      # Typst as WebAssembly, with its fonts, for the browser version.
      packages = nixpkgs.lib.genAttrs systems (system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
        in {
          typst-web = pkgs.stdenv.mkDerivation {
            pname = "typst-web";
            inherit (pkgs.typst) version src cargoDeps;
            nativeBuildInputs = with pkgs; [ cargo rustc rustPlatform.cargoSetupHook lld ];
            postPatch = "cp -r ${./typst-web} crates/typst-web";
            env = {
              CARGO_TARGET_WASM32_UNKNOWN_UNKNOWN_LINKER = "lld";
              CARGO_PROFILE_RELEASE_OPT_LEVEL = "s";
              CARGO_PROFILE_RELEASE_LTO = "thin";
              CARGO_PROFILE_RELEASE_PANIC = "abort";
              CARGO_PROFILE_RELEASE_STRIP = "true";
            };
            buildPhase = ''
              cargo build --offline --release -j "$NIX_BUILD_CORES" \
                --target wasm32-unknown-unknown -p typst-web
            '';
            installPhase = ''
              mkdir -p $out/licenses
              cp target/wasm32-unknown-unknown/release/typst_web.wasm $out/typst.wasm
              assets=$(echo $cargoDeps/source-registry-0/typst-assets-*)
              cp $assets/files/fonts/{LibertinusSerif-{Regular,Bold,Italic,BoldItalic},NewCM10-{Regular,Bold,Italic,BoldItalic},NewCMMath-{Book,Bold}}.otf \
                $assets/files/fonts/DejaVuSansMono.ttf $out
              cp LICENSE $out/licenses/Typst.txt
              cp NOTICE $out/licenses/Typst-NOTICE.txt
              cp $assets/NOTICE $out/licenses/Fonts.txt
            '';
            dontFixup = true;
          };
        });

      devShells = nixpkgs.lib.genAttrs systems (system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
        in {
          default = pkgs.mkShell {
            PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH =
              if pkgs.stdenv.hostPlatform.isLinux then "${pkgs.chromium}/bin/chromium" else null;
            packages = with pkgs; [
              nodejs_24
              pnpm
              curl
              typst
            ];
          };
        });
    };
}
