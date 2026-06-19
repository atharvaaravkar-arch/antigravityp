import os
import requests
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Cache variables in-memory
feed_cache = None
cache_error = None

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

def fetch_and_parse_feed():
    try:
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        }
        response = requests.get(FEED_URL, headers=headers, timeout=15)
        response.raise_for_status()
        
        # Parse XML
        root = ET.fromstring(response.content)
        # Atom feed namespace
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        
        parsed_items = []
        item_id = 0
        
        for entry in root.findall('atom:entry', ns):
            date_str = entry.find('atom:title', ns).text
            if not date_str:
                date_str = "Unknown Date"
            else:
                date_str = date_str.strip()
            
            updated_elem = entry.find('atom:updated', ns)
            updated_str = updated_elem.text.strip() if updated_elem is not None else ""
            
            # Extract main link
            link_elem = entry.find("atom:link[@rel='alternate']", ns)
            if link_elem is not None:
                link = link_elem.attrib.get('href', '')
            else:
                link_elem = entry.find("atom:link", ns)
                link = link_elem.attrib.get('href', '') if link_elem is not None else ''
            
            content_elem = entry.find('atom:content', ns)
            content_html = content_elem.text if content_elem is not None else ''
            
            if not content_html:
                continue
                
            # Parse the content HTML to split into individual updates
            soup = BeautifulSoup(content_html, 'html.parser')
            
            # Find all elements and chunk them by <h3>
            chunks = []
            current_type = None
            current_html_parts = []
            
            # Loop through elements at root of content
            for child in soup.contents:
                if child.name == 'h3':
                    # Save previous chunk if it has content
                    if current_html_parts:
                        chunks.append((current_type or "Update", "".join(str(x) for x in current_html_parts)))
                        current_html_parts = []
                    current_type = child.get_text().strip()
                else:
                    current_html_parts.append(child)
                    
            # Add final chunk
            if current_html_parts:
                chunks.append((current_type or "Update", "".join(str(x) for x in current_html_parts)))
            elif current_type and not chunks:
                # If only h3 is present
                chunks.append((current_type, ""))
                
            # If no chunks were made, use the whole content
            if not chunks:
                chunks.append(("Update", content_html))
                
            for idx, (utype, uhtml) in enumerate(chunks):
                uhtml = uhtml.strip()
                if not uhtml and len(chunks) > 1:
                    continue # Skip empty chunks if we have multiple
                
                # Filter out deprecations
                if 'deprecat' in utype.lower():
                    continue
                
                # Parse with bs4 to clean and adjust links
                usoup = BeautifulSoup(uhtml, 'html.parser')
                
                # Fix relative links to cloud.google.com
                for a_tag in usoup.find_all('a'):
                    href = a_tag.get('href', '')
                    if href.startswith('/'):
                        a_tag['href'] = 'https://cloud.google.com' + href
                        a_tag['target'] = '_blank'
                        a_tag['rel'] = 'noopener noreferrer'
                    elif href.startswith('http'):
                        a_tag['target'] = '_blank'
                        a_tag['rel'] = 'noopener noreferrer'
                
                fixed_html = str(usoup)
                
                # Get plain text for sharing
                text = usoup.get_text(separator=' ')
                text = ' '.join(text.split())
                
                # Create a specific anchor link if possible
                anchor_suffix = ""
                if len(chunks) > 1:
                    # Try to anchor to the specific date or type
                    # The feed titles look like "June 17, 2026"
                    formatted_date = date_str.replace(" ", "_").replace(",", "")
                    anchor_suffix = f"#{formatted_date}"
                
                specific_link = link if link else "https://cloud.google.com/bigquery/docs/release-notes"
                if anchor_suffix and not specific_link.endswith(anchor_suffix):
                    # Strip existing hashes and add specific one
                    base_link_no_hash = specific_link.split('#')[0]
                    specific_link = f"{base_link_no_hash}{anchor_suffix}"

                item_id += 1
                parsed_items.append({
                    'id': f"item-{item_id}",
                    'date': date_str,
                    'updated': updated_str,
                    'type': utype,
                    'content_html': fixed_html,
                    'content_text': text,
                    'link': specific_link
                })
                
        return parsed_items, None
    except Exception as e:
        import traceback
        print(traceback.format_exc())
        return [], str(e)

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    global feed_cache, cache_error
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    
    if feed_cache is None or force_refresh:
        items, error = fetch_and_parse_feed()
        if error:
            # If we have cached content, return it along with the error
            if feed_cache:
                return jsonify({
                    'success': False, 
                    'error': error, 
                    'releases': feed_cache,
                    'note': 'Using stale cache due to fetch error'
                }), 200
            return jsonify({'success': False, 'error': error}), 500
        feed_cache = items
        cache_error = None
        
    return jsonify({
        'success': True, 
        'releases': feed_cache
    })

if __name__ == '__main__':
    # Bind to 127.0.0.1:5000 and run
    app.run(debug=True, port=5000)
