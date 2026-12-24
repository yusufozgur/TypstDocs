//! Typst for the browser: files and fonts come from JavaScript, documents go back to it.
use std::cell::RefCell;
use std::collections::HashMap;

use typst::diag::{FileError, FileResult, Severity, SourceDiagnostic};
use typst::foundations::{Bytes, Datetime, Duration};
use typst::syntax::{FileId, RootedPath, Source, VirtualPath, VirtualRoot};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::{Feature, Library, LibraryExt, World, WorldExt};
use typst_html::{HtmlDocument, HtmlOptions};
use typst_layout::PagedDocument;
use typst_pdf::PdfOptions;
use typst_svg::SvgOptions;

struct Page {
    library: LazyHash<Library>,
    plain: LazyHash<Library>,
    book: LazyHash<FontBook>,
    fonts: Vec<Font>,
    files: HashMap<FileId, Bytes>,
    html: bool,
}

fn id(path: &str) -> Option<FileId> {
    Some(RootedPath::new(VirtualRoot::Project, VirtualPath::new(path).ok()?).intern())
}

impl World for Page {
    fn library(&self) -> &LazyHash<Library> {
        if self.html { &self.library } else { &self.plain }
    }
    fn book(&self) -> &LazyHash<FontBook> {
        &self.book
    }
    fn main(&self) -> FileId {
        id("main.typ").unwrap()
    }
    fn source(&self, id: FileId) -> FileResult<Source> {
        let bytes = self.file(id)?;
        let text = std::str::from_utf8(&bytes).map_err(|_| FileError::InvalidUtf8)?;
        Ok(Source::new(id, text.into()))
    }
    fn file(&self, id: FileId) -> FileResult<Bytes> {
        let missing = || FileError::NotFound(id.vpath().get_without_slash().into());
        self.files.get(&id).cloned().ok_or_else(missing)
    }
    fn font(&self, index: usize) -> Option<Font> {
        self.fonts.get(index).cloned()
    }
    fn today(&self, _: Option<Duration>) -> Option<Datetime> {
        None
    }
}

thread_local! {
    static PAGE: RefCell<Page> = RefCell::new(Page {
        library: LazyHash::new(
            Library::builder().with_features([Feature::Html].into_iter().collect()).build(),
        ),
        plain: LazyHash::new(Library::default()),
        book: LazyHash::new(FontBook::new()),
        fonts: Vec::new(),
        files: HashMap::new(),
        html: false,
    });
    static OUTPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

// Mirrors the layout of the command line's reports, which the app already reads.
fn report(world: &Page, errors: &[SourceDiagnostic]) -> String {
    let mut out = String::new();
    for error in errors.iter().filter(|error| error.severity == Severity::Error) {
        out += &format!("error: {}\n", error.message);
        let place = error.span.id().and_then(|id| {
            let start = world.range(error.span)?.start;
            let (line, column) = world.source(id).ok()?.lines().byte_to_line_column(start)?;
            Some(format!("  ┌─ {}:{}:{}\n", id.vpath().get_without_slash(), line + 1, column))
        });
        out += &place.unwrap_or_default();
        for hint in &error.hints {
            out += &format!("  = hint: {}\n", hint.v);
        }
    }
    out
}

fn export(world: &Page, format: u32) -> Result<Vec<u8>, String> {
    let explain = |errors: &[SourceDiagnostic]| report(world, errors);
    if format == 2 {
        let document = typst::compile::<HtmlDocument>(world).output.map_err(|e| explain(&e))?;
        let html = typst_html::html(&document, &HtmlOptions::default());
        return html.map(String::into_bytes).map_err(|e| explain(&e));
    }
    let document = typst::compile::<PagedDocument>(world).output.map_err(|e| explain(&e))?;
    if format == 1 {
        let page = document.pages().first().ok_or("error: no pages")?;
        return Ok(typst_svg::svg(page, &SvgOptions::default()).into_bytes());
    }
    typst_pdf::pdf(&document, &PdfOptions::default()).map_err(|e| explain(&e))
}

/// Reserves memory that JavaScript fills. The functions below take it back.
#[unsafe(no_mangle)]
pub extern "C" fn reserve(length: usize) -> *mut u8 {
    Box::leak(vec![0u8; length].into_boxed_slice()).as_mut_ptr()
}

/// # Safety
/// The pointer and length must come from `reserve`.
unsafe fn take(pointer: *mut u8, length: usize) -> Vec<u8> {
    unsafe { Vec::from_raw_parts(pointer, length, length) }
}

/// # Safety
/// The pointer and length must come from `reserve`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn add_font(pointer: *mut u8, length: usize) {
    let data = Bytes::new(unsafe { take(pointer, length) });
    PAGE.with_borrow_mut(|page| {
        page.fonts.extend(Font::iter(data));
        page.book = LazyHash::new(FontBook::from_fonts(&page.fonts));
    });
}

/// # Safety
/// Both pointers and lengths must come from `reserve`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn add_file(name: *mut u8, name_length: usize, data: *mut u8, length: usize) {
    let (name, data) = unsafe { (take(name, name_length), take(data, length)) };
    if let Some(id) = String::from_utf8(name).ok().and_then(|name| id(&name)) {
        PAGE.with_borrow_mut(|page| page.files.insert(id, Bytes::new(data)));
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn clear_files() {
    PAGE.with_borrow_mut(|page| page.files.clear());
}

/// Compiles main.typ to PDF (0), SVG (1) or HTML (2). Returns whether it worked. The output is
/// the document or the errors.
#[unsafe(no_mangle)]
pub extern "C" fn compile(format: u32) -> u32 {
    PAGE.with_borrow_mut(|page| page.html = format == 2);
    let result = PAGE.with_borrow(|page| export(page, format));
    comemo::evict(10);
    let (ok, bytes) = match result {
        Ok(bytes) => (1, bytes),
        Err(report) => (0, report.into_bytes()),
    };
    OUTPUT.with_borrow_mut(|output| *output = bytes);
    ok
}

#[unsafe(no_mangle)]
pub extern "C" fn output_pointer() -> *const u8 {
    OUTPUT.with_borrow(|output| output.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn output_length() -> usize {
    OUTPUT.with_borrow(Vec::len)
}
